const { act, fireEvent, render } = require("@testing-library/react-native");

jest.mock("react-native-safe-area-context", () => {
  const React = require("react");
  const { View } = require("react-native");
  return {
    SafeAreaView: ({ children, ...props }) =>
      React.createElement(View, { ...props, testID: "home-safe-area" }, children)
  };
});

const mockSetLang = jest.fn().mockResolvedValue(undefined);
const mockFetchProducts = jest.fn();
jest.mock("../../src/lib/lang", () => ({
  useLang: () => ({
    dict: {
      brand: "Capella Arabic brand",
      common: { loading: "Loading" },
      langSwitch: { ar: "العربية", en: "English" }
    },
    lang: "ar",
    setLang: mockSetLang
  })
}));
jest.mock("../../src/lib/api/client", () => ({
  fetchProducts: (...args) => mockFetchProducts(...args)
}));

async function renderHomeScreen() {
  const HomeScreen = require("../../app/index").default;
  const view = render(<HomeScreen />);
  await act(async () => {});
  return view;
}

beforeEach(() => {
  mockSetLang.mockReset();
  mockSetLang.mockResolvedValue(undefined);
  mockFetchProducts.mockReset();
  mockFetchProducts.mockResolvedValue([
    { id: 1, name: { ar: "Arabic serum", en: "English serum" } }
  ]);
});

describe("Expo Router scaffold", () => {
  test("renders the catalog returned for the active language", async () => {
    const view = await renderHomeScreen();

    expect(view.getByText("Arabic serum")).toBeTruthy();
    expect(mockFetchProducts).toHaveBeenCalledWith({ lang: "ar", throwOnError: true });
  });

  test("renders no product rows when the catalog is empty", async () => {
    mockFetchProducts.mockResolvedValueOnce([]);
    const view = await renderHomeScreen();

    expect(view.queryByText("Arabic serum")).toBeNull();
    expect(view.queryByRole("alert")).toBeNull();
  });

  test("shows the load failure instead of an empty catalog", async () => {
    mockFetchProducts.mockRejectedValueOnce(new Error("offline"));
    const view = await renderHomeScreen();

    expect(view.getByRole("alert").props.children).toBe("offline");
  });

  test("provides temporary controls for device RTL acceptance", async () => {
    const view = await renderHomeScreen();

    fireEvent.press(view.getByRole("button", { name: "English" }));

    expect(mockSetLang).toHaveBeenCalledWith("en");
    expect(view.getByRole("button", { name: "العربية" })).toBeTruthy();
  });
});
