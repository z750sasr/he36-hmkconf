import type { Commander } from "$lib/keyboard/commander"
import { HMK_Command } from "."

type Reading = [label: string, value: number, unit?: string]
export type HE36DiagnosticGroup = { title: string; readings: Reading[] }

const usbNames = [
  "Queue depth",
  "Queue capacity",
  "Queue high-water mark",
  "Queue overflows",
  "Expired reports",
  "Discarded reports",
  "Commits during resynchronization",
  "Failed transfers",
  "Unexpected completions",
  "Invalid completion lengths",
  "Endpoint ready without completion",
]
const rgbNames = [
  "Scheduled frames",
  "Rendered frames",
  "Changed frames",
  "Unchanged frames skipped",
  "DMA transmissions started",
  "DMA transmissions completed",
  "DMA errors",
  "Missed deadlines",
  "Obsolete frames discarded",
  "Encoding restarts",
]
const adcNames = [
  "Valid banks",
  "Acquired matrices",
  "Published banks",
  "Processed banks",
  "Processed matrices",
  "DMA errors",
  "Synchronization errors",
  "Unexpected triggers",
  "Timeouts",
  "DMA IRQ entries",
  "Queue overflows",
  "Dropped banks",
  "Queue high-water mark",
  "Acquisition restarts",
]

const elapsed = (first: number, last: number) => (last - first) >>> 0

async function page(commander: Commander, command: HMK_Command, index: number) {
  const response = await commander.sendCommand({
    command,
    payload: command === HMK_Command.HE36_SCAN_TELEMETRY ? [index] : [1, index],
  })
  if (
    response.byteLength !== 63 ||
    response.getUint8(0) !== 1 ||
    response.getUint8(1) !== index ||
    response.getUint8(2) !== 0
  )
    throw new Error("The keyboard returned an invalid diagnostic page.")
  return Array.from({ length: 15 }, (_, i) =>
    response.getUint32(3 + i * 4, true),
  )
}

export async function he36Diagnostics(
  commander: Commander,
): Promise<HE36DiagnosticGroup[]> {
  const scan = (index: number) =>
    page(commander, HMK_Command.HE36_SCAN_TELEMETRY, index)
  const transport = (index: number) =>
    page(commander, HMK_Command.HE36_TRANSPORT_DIAGNOSTICS, index)
  const configuration = await scan(0)
  const usb = await transport(0)
  const keys = await transport(1)
  const bar = await transport(2)
  const time1 = await scan(2)
  const time2 = await scan(3)
  const timing = await scan(4)
  const first = await scan(1)
  await new Promise<void>((resolve) => setTimeout(resolve, 350))
  const last = await scan(1)
  const tickHz = configuration[13]
  const ticks = elapsed(first[0], last[0])
  if (!tickHz || !ticks)
    throw new Error("The ADC telemetry clock did not advance.")
  const rate = (i: number) => (elapsed(first[i], last[i]) * tickHz) / ticks
  const us = (ticks: number) => (ticks * 1_000_000) / tickHz

  function rgbGroup(title: string, values: number[]): HE36DiagnosticGroup {
    return {
      title,
      readings: [
        ["Last completed frame rate", values[14] / 1000, "FPS"],
        ...rgbNames.map((label, i): Reading => [label, values[i]]),
        ["Maximum render time", us(values[10]), "µs"],
        ["Maximum encoding time", values[11], "µs"],
        ["Last completed-frame interval", values[12], "µs"],
        ["Maximum completed-frame interval", values[13], "µs"],
      ],
    }
  }

  return [
    {
      title: "ADC acquisition",
      readings: [
        ["Acquired scan rate", rate(2), "Hz"],
        ["Processed scan rate", rate(5), "Hz"],
        ...adcNames.map((label, i): Reading => [label, last[i + 1]]),
        ["Bank target overruns", configuration[14]],
        ["Maximum bank interval", us(time1[2]), "µs"],
        ["Maximum scanner service interval", us(time1[5]), "µs"],
        ["Maximum foreground processing time", us(time2[11]), "µs"],
        ["Maximum DMA ISR time", us(time2[14]), "µs"],
        ["Settings pauses", timing[3]],
        ["Maximum settings pause", us(timing[2]), "µs"],
      ],
    },
    {
      title: "USB keyboard transport",
      readings: [
        ...usbNames.map((label, i): Reading => [label, usb[i]]),
        ["Maximum retired transfer age", usb[11], "ms"],
        ["Queue age limit", usb[12], "ms"],
      ],
    },
    rgbGroup("Keyboard RGB", keys),
    rgbGroup("Lightbar RGB", bar),
  ]
}
