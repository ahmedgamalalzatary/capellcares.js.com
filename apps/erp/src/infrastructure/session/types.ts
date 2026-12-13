export type AdminAuthUser = {
  name: string;
  email: string;
  role: "admin" | "staff";
  permissionKeys: string[];
};
