import type { Supplier } from "../types";

// Synthetic suppliers for the demo.
export const suppliers: Supplier[] = [
  { id: "S1", name: "Ningbo Homeware Co., Ltd.", short: "Ningbo Homeware", city: "Ningbo", email: "export@nb-homeware.cn", lang: "EN" },
  { id: "S2", name: "Shenzhen Brightlite Electronics Co.", short: "Brightlite", city: "Shenzhen", email: "sales@brightlite-sz.cn", lang: "EN" },
  { id: "S3", name: "Yiwu Festive Decorations Co.", short: "Yiwu Festive", city: "Yiwu", email: "export@yiwufestive.cn", lang: "ZH" },
  { id: "S4", name: "Xiamen GreenLeaf Garden Products", short: "GreenLeaf Garden", city: "Xiamen", email: "orders@greenleaf-xm.cn", lang: "EN" },
  { id: "S5", name: "Guangzhou KitchenCraft Industrial", short: "KitchenCraft", city: "Guangzhou", email: "docs@kitchencraft-gz.cn", lang: "ZH" },
  { id: "S6", name: "Qingdao Haiyang Tools Mfg.", short: "Haiyang Tools", city: "Qingdao", email: "export@haiyangtools.cn", lang: "EN" },
];

export const supplierById = (id: string) => suppliers.find((s) => s.id === id)!;
