<script lang="ts">
  import { asset, resolve } from "$app/paths"
  import { Button } from "$lib/components/ui/button"
  import type { Keyboard } from "$lib/keyboard"
  import { Commander } from "$lib/keyboard/commander"
  import { selectHMKDevice } from "$lib/keyboard/device"
  import { connect as connectKeyboard } from "$lib/keyboard/hmk-keyboard.svelte"
  import { HMK_Command } from "$lib/libhmk/commands"
  import { availableFirmware, type BundledFirmware } from "./firmware"

  const appStart = 0x08000100
  const capacity = 0x1de00
  const pageSize = 256
  let device = $state<HIDDevice>()
  let fileInput = $state<HTMLInputElement>()
  let image = $state<Uint8Array>()
  let fileName = $state("")
  let selectedFirmware = $state<BundledFirmware["path"]>()
  let busy = $state(false)
  let ready = $state(false)
  let progress = $state(0)
  let finished = $state(false)
  let canRestart = $state(false)
  let restarted = $state(false)
  let enteringRecovery = $state(false)
  let error = $state("")

  function word(value: number) {
    return [
      value & 255,
      (value >>> 8) & 255,
      (value >>> 16) & 255,
      value >>> 24,
    ]
  }

  function checksum(bytes: Uint8Array) {
    let crc = 0xffffffff
    for (const byte of bytes) {
      crc ^= byte
      for (let bit = 0; bit < 8; bit++)
        crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1))
    }
    return (crc ^ 0xffffffff) >>> 0
  }

  function validateImageSize(size: number) {
    if (size < 512 || size > capacity || size % 4)
      throw new Error("Invalid HE36 application size.")
  }

  async function selectImage(
    name: string,
    read?: () => Promise<ArrayBuffer>,
    firmwarePath?: BundledFirmware["path"],
  ) {
    if (busy) return
    image = undefined
    fileName = ""
    selectedFirmware = undefined
    finished = false
    restarted = false
    progress = 0
    error = ""
    if (!read) return
    busy = true
    try {
      const bytes = new Uint8Array(await read())
      validateImageSize(bytes.length)
      const view = new DataView(bytes.buffer)
      const upper = view.getUint32(0, true)
      const lower = view.getInt32(4, true)
      const handler = (upper & ~0xfff) + (lower >> 20)
      if (
        (upper & 0xfff) !== 0x2b7 ||
        (lower & 0xfffff) !== 0x28293 ||
        view.getUint32(8, true) !== 0x28067 ||
        view.getUint32(12, true) !== 0x46363348 ||
        view.getUint32(16, true) !== appStart ||
        view.getUint32(64, true) !== 0x20007e00 ||
        handler & 1 ||
        handler < appStart + 0x1e0 ||
        handler >= appStart + bytes.length
      )
        throw new Error(
          "Use an HE36 Foundation application BIN linked at 0x08000100.",
        )
      image = bytes
      fileName = name
      selectedFirmware = firmwarePath
    } catch (reason) {
      error = String(reason)
    } finally {
      busy = false
    }
  }

  function selectFile(file: File | undefined) {
    return selectImage(
      file?.name ?? "",
      file &&
        (async () => {
          validateImageSize(file.size)
          return file.arrayBuffer()
        }),
    )
  }

  function selectBundledFirmware(firmware: BundledFirmware) {
    if (busy) return
    if (fileInput) fileInput.value = ""
    return selectImage(
      firmware.name,
      async () => {
        const response = await fetch(asset(firmware.path))
        if (!response.ok)
          throw new Error("Could not download the bundled firmware.")
        const bytes = await response.arrayBuffer()
        validateImageSize(bytes.byteLength)
        const digest = Array.from(
          new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
          (byte) => byte.toString(16).padStart(2, "0"),
        ).join("")
        if (digest !== firmware.sha256)
          throw new Error("The bundled firmware failed its integrity check.")
        return bytes
      },
      firmware.path,
    )
  }

  async function enterBootloader() {
    if (busy || ready) return
    busy = true
    error = ""
    enteringRecovery = false
    let keyboard: Keyboard | undefined
    try {
      const selected = await selectHMKDevice({
        vendorId: 0x1209,
        productId: 0x0001,
      })
      if (!selected) return
      keyboard = await connectKeyboard(selected)
      if (!keyboard.metadata.he36Foundation || !keyboard.enterRecovery)
        throw new Error("Select an HE36 running Foundation firmware.")
      await keyboard.enterRecovery()
      enteringRecovery = true
    } catch (reason) {
      error = String(reason)
    } finally {
      await keyboard?.disconnect().catch(console.error)
      busy = false
    }
  }

  async function connect() {
    error = ""
    ready = false
    canRestart = false
    restarted = false
    busy = true
    let commander: Commander | undefined
    let attempted: HIDDevice | undefined
    try {
      if (!navigator.hid)
        throw new Error("Open this page in a browser that supports WebHID.")
      const [selected] = await navigator.hid.requestDevice({
        filters: [
          { vendorId: 0x1209, productId: 0x0002, usagePage: 0xff00, usage: 1 },
        ],
      })
      if (!selected) return
      if (device !== selected) finished = false
      if (device?.opened && device !== selected) await device.close()
      device = attempted = selected
      if (!selected.opened) await selected.open()
      commander = new Commander(selected)
      const info = await commander.sendCommand({
        command: HMK_Command.HE36_UPDATE_INFO,
      })
      if (
        info.getUint8(0) ||
        new TextDecoder().decode(
          new Uint8Array(info.buffer, info.byteOffset + 1, 4),
        ) !== "HE36" ||
        info.getUint8(5) !== 1 ||
        info.getUint32(6, true) !== capacity
      )
        throw new Error(
          "The selected USB device is not the HE36 Foundation recovery device.",
        )
      ready = true
      enteringRecovery = false
      canRestart = !!(info.getUint8(10) & 1)
      if (canRestart) finished = info.getUint8(11) === 1
    } catch (reason) {
      error =
        reason instanceof Error && reason.message === "Command timed out."
          ? "The HE36 Recovery device opened but did not reply to the identification command. Firmware upload has not started."
          : String(reason)
    } finally {
      await commander?.clear()
      if (!ready && attempted?.opened)
        await attempted.close().catch(console.error)
      busy = false
    }
  }

  async function install() {
    const bytes = image
    if (!ready || !device?.opened || !bytes || busy) return
    busy = true
    finished = false
    progress = 0
    error = ""
    const commander = new Commander(device)
    async function send(command: HMK_Command, payload: number[] = []) {
      const reply = await commander.sendCommand({
        command,
        payload,
        timeout: 10000,
      })
      if (reply.getUint8(0))
        throw new Error(
          "Firmware update failed (status " + reply.getUint8(0) + ").",
        )
      return reply
    }
    try {
      await send(HMK_Command.HE36_UPDATE_BEGIN, [
        ...word(bytes.length),
        ...word(checksum(bytes)),
      ])
      for (let offset = 0; offset < bytes.length;) {
        const count = Math.min(
          58,
          bytes.length - offset,
          pageSize - (offset % pageSize),
        )
        const part = bytes.subarray(offset, offset + count)
        const reply = await send(HMK_Command.HE36_UPDATE_WRITE, [
          ...word(offset),
          count,
          ...part,
        ])
        offset += count
        if (reply.getUint32(1, true) !== offset)
          throw new Error("Firmware update offset mismatch.")
        progress = offset
      }
      await send(HMK_Command.HE36_UPDATE_FINISH)
      finished = true
    } catch (reason) {
      error = String(reason) + " Reconnect recovery and start again."
      ready = false
    } finally {
      await commander.clear()
      busy = false
    }
  }

  async function restart() {
    if (!canRestart || !finished || !ready || !device?.opened || busy) return
    busy = true
    error = ""
    const commander = new Commander(device)
    try {
      const reply = await commander.sendCommand({
        command: HMK_Command.HE36_UPDATE_RESTART,
      })
      if (reply.getUint8(0) !== 0)
        throw new Error("Recovery could not restart the keyboard.")
      restarted = true
      ready = false
    } catch (reason) {
      error = String(reason)
    } finally {
      await commander.clear()
      busy = false
    }
  }

  function preventReload(event: BeforeUnloadEvent) {
    if (busy) event.preventDefault()
  }

  $effect(() => {
    const hid = navigator.hid
    const disconnected = (event: HIDConnectionEvent) => {
      if (event.device === device) ready = false
    }
    hid?.addEventListener("disconnect", disconnected)
    return () => {
      hid?.removeEventListener("disconnect", disconnected)
      if (device?.opened) void device.close()
    }
  })
</script>

<svelte:window onbeforeunload={preventReload} />

<main class="mx-auto grid max-w-xl gap-5 p-6 pt-16">
  <h1 class="text-3xl font-semibold">HE36 USB recovery</h1>
  <p class="text-muted-foreground">
    Enter the bootloader from normal mode or connect a keyboard already in
    recovery. Then choose an available build or your own Foundation application
    BIN.
  </p>
  <div class="grid gap-4 rounded-lg border p-5">
    <Button
      variant="outline"
      onclick={enterBootloader}
      disabled={busy || ready}
    >
      Enter bootloader from normal mode
    </Button>
    {#if enteringRecovery}
      <p role="status" class="text-sm">
        When HE36 Recovery appears, connect it below to continue.
      </p>
    {/if}
    <Button variant="outline" onclick={connect} disabled={busy}
      >Connect recovery device</Button
    >
    {#if ready}<p role="status" class="text-sm">
        HE36 Recovery connected.
      </p>{/if}
    <fieldset class="grid gap-2">
      <legend class="mb-2 text-sm font-medium">Available firmware</legend>
      {#each availableFirmware as firmware (firmware.path)}
        <Button
          type="button"
          variant={selectedFirmware === firmware.path ? "secondary" : "outline"}
          class="h-auto flex-col items-start gap-1 p-3 text-left whitespace-normal"
          aria-pressed={selectedFirmware === firmware.path}
          disabled={busy}
          onclick={() => selectBundledFirmware(firmware)}
        >
          <span>{firmware.name}</span>
          <span class="text-xs font-normal text-muted-foreground"
            >{firmware.description}</span
          >
        </Button>
      {/each}
    </fieldset>
    <label class="grid gap-2 text-sm">
      Application BIN
      <input
        bind:this={fileInput}
        type="file"
        accept=".bin"
        disabled={busy}
        onchange={(event) => selectFile(event.currentTarget.files?.[0])}
      />
    </label>
    <Button onclick={install} disabled={!ready || !image || busy || finished}>
      {fileName ? "Install " + fileName : "Install firmware"}
    </Button>
    {#if image && (progress > 0 || finished)}
      <progress
        class="w-full"
        value={progress}
        max={image.length}
        aria-label="Firmware upload progress"
      ></progress>
    {/if}
    {#if restarted}
      <p role="status">
        Keyboard restarting. Reconnect it in the configurator.
      </p>
    {:else if finished}
      <p role="status">
        Firmware verified. {canRestart
          ? "Restart the keyboard to start it."
          : "Unplug and reconnect the keyboard to start it."}
      </p>
      {#if canRestart}
        <Button onclick={restart} disabled={!ready || busy}
          >Restart keyboard</Button
        >
      {/if}
    {/if}
    {#if error}<p role="alert" class="text-sm text-destructive">{error}</p>{/if}
  </div>
  {#if !busy}<a href={resolve("/")} class="w-fit text-sm underline"
      >Back to configurator</a
    >{/if}
</main>
