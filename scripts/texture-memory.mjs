const MIB = 1024 * 1024;

export const TEXTURE_MEMORY_BUDGETS = Object.freeze({
  phone: 256 * MIB,
  galaxyTabS9: 768 * MIB,
  desktop: 2 * 1024 * MIB,
});

function classifyAgainstBudget(bytes, budgetBytes) {
  const ratio = budgetBytes > 0 ? bytes / budgetBytes : Infinity;
  if (ratio <= 0.25) return "LOW";
  if (ratio <= 0.5) return "MODERATE";
  if (ratio <= 1) return "HIGH";
  return "EXTREME";
}

export function evaluateTextureMemory(analysis) {
  const encodedBytes = Number(analysis.textureBytes ?? 0);
  const estimatedDecodedBytes = Number(
    analysis.estimatedTextureDecodedBytes ?? analysis.estimatedTextureGPUBytes ?? 0,
  );
  const estimatedWithMipmaps = Number(
    analysis.estimatedTextureMemoryWithMipmapsBytes ?? analysis.estimatedTextureGPUBytes ?? 0,
  );
  const riskByDevice = Object.fromEntries(
    Object.entries(TEXTURE_MEMORY_BUDGETS).map(([device, budgetBytes]) => [
      device,
      classifyAgainstBudget(estimatedWithMipmaps, budgetBytes),
    ]),
  );
  const riskClass = riskByDevice.galaxyTabS9;
  const mobileSuitability = ["HIGH", "EXTREME"].includes(riskClass)
    ? "HIGH_RISK"
    : riskClass === "MODERATE" ? "CAUTION" : "SAFE";
  const recommendedViewerProfile = mobileSuitability === "HIGH_RISK"
    ? "desktop-only"
    : mobileSuitability === "CAUTION" ? "balanced" : "high";

  return {
    encodedBytes,
    estimatedDecodedBytes,
    estimatedWithMipmaps,
    textureCount: Number(analysis.textures ?? 0),
    maxTextureDimension: Math.max(
      Number(analysis.maxTextureWidth ?? 0),
      Number(analysis.maxTextureHeight ?? 0),
    ),
    riskClass,
    riskByDevice,
    mobileSuitability,
    recommendedViewerProfile,
    assumptions: {
      opaqueChannels: 3,
      alphaChannels: 4,
      mipmapMultiplier: 4 / 3,
      deviceBudgetBytes: TEXTURE_MEMORY_BUDGETS,
    },
  };
}

export function textureMemoryWarning(textureMemory) {
  if (!textureMemory || !["HIGH", "EXTREME"].includes(textureMemory.riskClass)) return null;
  return {
    code: "MOBILE_TEXTURE_MEMORY_HIGH",
    message: `Estimated decoded texture memory with mipmaps is ${(
      textureMemory.estimatedWithMipmaps / MIB
    ).toFixed(1)} MiB (${textureMemory.riskClass} for Galaxy Tab S9-class preview). `
      + "Publishing remains allowed; test on the target device.",
  };
}
