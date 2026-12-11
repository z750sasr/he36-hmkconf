export const availableFirmware = [
  {
    name: "XInput performance firmware",
    description: "Test build with optimized gamepad processing.",
    path: "/firmware/he36-xinput-performance-f8ead6f2.bin",
    sha256: "f8ead6f2e0b04cd9ef1932f0e937cd8bf044b171f40c4693703cb50360a8c085",
  },
  {
    name: "USB early-dispatch firmware",
    description: "Earlier test build with USB report timing improvements.",
    path: "/firmware/he36-usb-early-dispatch-d3bef337.bin",
    sha256: "d3bef337f6452697b10b41b10421a55dcfef39903af2c0d5bb8ff0e220918cd1",
  },
  {
    name: "60 FPS RGB recovery firmware",
    description:
      "Rollback build with 60 FPS lightbar and RGB transport recovery.",
    path: "/firmware/he36-rgb-recovery-60fps-56af08ac.bin",
    sha256: "56af08acf87068f8cd40c3c1d3722591e36e52e1d01d8d36e00f478c3ffabc53",
  },
] as const

export type BundledFirmware = (typeof availableFirmware)[number]
