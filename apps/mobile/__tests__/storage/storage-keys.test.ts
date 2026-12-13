jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

const mockAuthJSON = jest.fn();
jest.mock("../../src/lib/api/http", () => {
  class ApiError extends Error {
    status: number;
    code?: string;
    constructor(status: number, message: string, code?: string) {
      super(message);
      this.status = status;
      this.code = code;
    }
  }
  return {
    ApiError,
    authJSON: (...args: unknown[]) => mockAuthJSON(...args),
    configureAuthSessionAdapter: jest.fn()
  };
});

jest.mock("expo-secure-store", () => {
  const store = new Map<string, string>();
  return {
    __store: store,
    getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => { store.set(key, value); }),
    deleteItemAsync: jest.fn(async (key: string) => { store.delete(key); })
  };
});

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";

import {
  AUTH_STORAGE_KEY,
  CART_STORAGE_KEY,
  CUSTOMER_REFRESH_TOKEN_KEY,
  LANG_STORAGE_KEY
} from "../../src/constants/storage";
import { languageStorage, readPersistentValue } from "../../src/lib/persistent-storage";
import { bootstrapSession, getRefreshToken } from "../../src/lib/auth/token-store";

const secureStore = (SecureStore as unknown as { __store: Map<string, string> }).__store;

describe("mobile storage keys", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    secureStore.clear();
    mockAuthJSON.mockReset();
    jest.clearAllMocks();
  });

  it("reuses the storefront cart and auth keys and adds language and refresh-token keys", () => {
    expect(CART_STORAGE_KEY).toBe("capella.cart.v1");
    expect(AUTH_STORAGE_KEY).toBe("capella.auth.v1");
    expect(LANG_STORAGE_KEY).toBe("capella.lang.v1");
  });

  it("keeps a separate customer refresh token key", () => {
    expect(CUSTOMER_REFRESH_TOKEN_KEY).toBe("capella.customer.refresh-token.v1");
  });

  it("restores the saved language and cart, then refreshes the session without touching either", async () => {
    const lines = [{ type: "product", productId: 1, variantId: 11, qty: 2 }];
    const cartRaw = JSON.stringify(lines);
    await AsyncStorage.setItem(LANG_STORAGE_KEY, "en");
    await AsyncStorage.setItem(CART_STORAGE_KEY, cartRaw);
    await SecureStore.setItemAsync(CUSTOMER_REFRESH_TOKEN_KEY, "refresh-old");
    mockAuthJSON.mockResolvedValue({ accessToken: "access-new", refreshToken: "refresh-new" });

    await expect(readPersistentValue(languageStorage)).resolves.toBe("en");
    expect(await AsyncStorage.getItem(CART_STORAGE_KEY)).toBe(cartRaw);

    await expect(bootstrapSession()).resolves.toBe(true);
    expect(mockAuthJSON).toHaveBeenCalledWith("refresh", undefined, { refreshToken: "refresh-old" });
    expect(getRefreshToken()).toBe("refresh-new");
    expect(await SecureStore.getItemAsync(CUSTOMER_REFRESH_TOKEN_KEY)).toBe("refresh-new");

    // Refresh data lives in SecureStore and must never rewrite the cart or language entries.
    expect(await AsyncStorage.getItem(CART_STORAGE_KEY)).toBe(cartRaw);
    expect(await AsyncStorage.getItem(LANG_STORAGE_KEY)).toBe("en");
  });
});
