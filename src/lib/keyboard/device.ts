const hmkUsage = { usagePage: 0xffab, usage: 0xab }

function isHMKDevice(device: HIDDevice) {
  return device.collections.some(
    ({ usagePage, usage }) =>
      usagePage === hmkUsage.usagePage && usage === hmkUsage.usage,
  )
}

export async function selectHMKDevice() {
  if (!navigator.hid) {
    throw new Error(
      "Open hmkconf in desktop Chrome or Edge to connect over WebHID.",
    )
  }

  const authorized = (await navigator.hid.getDevices()).filter(isHMKDevice)
  if (authorized.length === 1) return authorized[0]

  const choices = await navigator.hid.requestDevice({ filters: [hmkUsage] })
  return choices.find(isHMKDevice)
}
