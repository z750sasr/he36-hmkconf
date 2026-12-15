export const availableFirmware = [
  {
    name: "HE36 RGB and timer performance firmware",
    description:
      "Latest build with faster timestamp conversion and RGB rendering.",
    path: "/firmware/he36-rgb-timer-performance-801434e6.bin",
    sha256: "801434e6e71af3f69fffb28649d2434f6ca3120c3ff3c6be5f6839457d386b72",
  },
] as const

export type BundledFirmware = (typeof availableFirmware)[number]
