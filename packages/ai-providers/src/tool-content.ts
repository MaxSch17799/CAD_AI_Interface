import type { ToolResult } from "../../shared-types/src";

/** App Server generated DynamicToolCallOutputContentItem (installed 26.1007). */
export function toolContent(result: ToolResult) {
  const { images, ...summary } = result;
  return {
    contentItems: [
      { type: "inputText", text: JSON.stringify(summary) },
      ...(result.ok
        ? (images ?? []).slice(0, 4).map(({ imageUrl }) => {
            if (
              !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(imageUrl) ||
              imageUrl.length > 12_000_000
            )
              throw new Error("Invalid project reference image.");
            return { type: "inputImage", imageUrl };
          })
        : []),
    ],
    success: result.ok,
  };
}
