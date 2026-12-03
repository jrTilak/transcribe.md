import { defineConfig } from "wxt";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  manifest: {
    name: "transcribe.md",
    description:
      "Export YouTube video and playlist captions to Markdown or text.",
    permissions: [
      "activeTab",
      "scripting",
      "contextMenus",
      "downloads",
      "storage",
    ],
    host_permissions: ["https://www.youtube.com/*"],
    browser_specific_settings: {
      gecko: {
        id: "transcribe-md@extensions.local",
        strict_min_version: "140.0",
        data_collection_permissions: {
          required: ["browsingActivity", "websiteContent"],
        },
      },
    },
  },
});
