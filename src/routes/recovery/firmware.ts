export const availableFirmware = [
  {
    name: "HE36 production-performance firmware",
    description:
      "Latest build with optimized gamepad processing and reduced diagnostic overhead.",
    path: "/firmware/he36-production-performance-e3464924.bin",
    sha256: "e3464924ba72640312c0475308065d0b8e2a6b7a5b10010cbd6f7a63277940d3",
  },
] as const

export type BundledFirmware = (typeof availableFirmware)[number]
