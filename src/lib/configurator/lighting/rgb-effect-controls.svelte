<script lang="ts">
  import Switch from "$lib/components/switch.svelte"
  import { Button } from "$lib/components/ui/button"
  import {
    he36ColorHex,
    he36DeviceColor,
    he36FxSlot,
    he36RgbFxOptions,
    type HE36LedZone,
    type HE36RgbEffect,
    type HE36RgbEffectStatus,
  } from "$lib/libhmk/commands/he36-led"
  import ColorPicker from "./color-picker.svelte"

  let {
    zone,
    current,
    apply,
    supportsRainbow = false,
    supportsFx = false,
  }: {
    zone: HE36LedZone
    current: HE36RgbEffectStatus
    apply: (effect: HE36RgbEffect) => Promise<void>
    supportsRainbow?: boolean
    supportsFx?: boolean
  } = $props()

  const modes = [
    [0, "Custom colors"],
    [1, "Spectrum"],
    [2, "Stairs"],
    [3, "Static"],
    [4, "Breathing"],
    [5, "Hundred Flowers"],
    [6, "Waves"],
    [7, "Up and Down Waves"],
    [8, "Fountain"],
    [9, "Galaxy"],
    [10, "Rotation"],
    [11, "Tide"],
    [12, "Ocean Waves"],
    [13, "Ripples"],
    [14, "Always On Ripples"],
    [15, "Single Point"],
    [16, "Grid"],
    [17, "Piano"],
    [18, "Flowing Light"],
    [19, "Raindrops"],
    [20, "Starlight"],
    [21, "Fireworks"],
    [22, "Waveband"],
    [23, "Palette Cycle"],
    [255, "Off"],
  ] as const

  const label = $derived(zone === "keys" ? "Keyboard" : "Lightbar")
  const choices = $derived(
    zone === "keys"
      ? modes.filter(([mode]) => mode !== 23)
      : modes.filter(([mode]) => [0, 1, 3, 4, 6, 23, 255].includes(mode)),
  )
  let mode = $state(0)
  let speed = $state(3)
  let brightness = $state(100)
  let reverse = $state(false)
  let rainbow = $state(false)
  let fxByPreset = $state<number[]>([])
  const fx = $derived(fxByPreset[he36FxSlot(mode)] ?? 0)
  let hex = $state("#ffffff")
  let busy = $state(false)
  let error = $state("")
  const hasDirection = $derived(
    [1, 6, 7, 8, 9, 10, 11, 12, 16, 18, 19, 21, 22, 23].includes(mode),
  )
  const hasColor = $derived(![0, 1, 5, 23, 255].includes(mode))
  const hasRainbow = $derived(
    supportsRainbow && zone === "keys" && hasColor && mode !== 3,
  )
  const hasSpeed = $derived(
    ![0, 2, 3, 15, 255].includes(mode) || (hasRainbow && rainbow),
  )
  const rotating = $derived(mode === 9 || mode === 10)
  const dirty = $derived(
    mode !== current.mode ||
      speed !== current.speed ||
      brightness !== current.brightness ||
      reverse !== current.reverse ||
      (hasRainbow && rainbow) !== current.rainbow ||
      (supportsFx && fx !== current.fxByPreset[he36FxSlot(mode)]) ||
      hex !== he36ColorHex(current.color),
  )

  $effect(() => {
    mode = current.mode
    speed = current.speed
    brightness = current.brightness
    reverse = current.reverse
    rainbow = current.rainbow
    fxByPreset = current.fxByPreset.slice()
    hex = he36ColorHex(current.color)
  })

  async function applyDraft() {
    busy = true
    error = ""
    try {
      await apply({
        mode,
        speed,
        brightness,
        reverse,
        rainbow: hasRainbow && rainbow,
        fx: supportsFx ? fx : undefined,
        color: he36DeviceColor(hex),
      })
    } catch (reason) {
      error = String(reason)
    } finally {
      busy = false
    }
  }
</script>

<fieldset
  class="flex flex-wrap items-end gap-x-4 gap-y-3 rounded-lg border bg-card px-4 pb-4 text-card-foreground"
  disabled={busy}
>
  <legend class="px-1 text-sm font-medium">{label} effect</legend>
  <label class="grid gap-1 text-sm">
    <span>Preset</span>
    <select
      aria-label="{label} preset"
      bind:value={mode}
      class="h-9 min-w-36 rounded-md border bg-background px-2 text-sm"
    >
      {#each choices as [id, name] (id)}
        <option value={id} disabled={!current.available && id !== 0}
          >{name}</option
        >
      {/each}
    </select>
  </label>
  <label class="grid gap-1 text-sm">
    <span>Brightness · {brightness}%</span>
    <input
      class="h-9 w-28 accent-primary"
      type="range"
      min="0"
      max="100"
      bind:value={brightness}
      aria-label="{label} brightness"
    />
  </label>
  {#if hasSpeed}
    <label class="grid gap-1 text-sm">
      <span>Speed · {speed}</span>
      <input
        class="h-9 w-20 accent-primary"
        type="range"
        min="1"
        max="5"
        bind:value={speed}
        aria-label="{label} speed"
      />
    </label>
  {/if}
  {#if hasDirection}
    <label class="grid gap-1 text-sm">
      <span>Direction</span>
      <select
        aria-label="{label} direction"
        bind:value={reverse}
        class="h-9 rounded-md border bg-background px-2 text-sm"
      >
        <option value={false}>{rotating ? "Clockwise" : "Forward"}</option>
        <option value={true}>{rotating ? "Counterclockwise" : "Reverse"}</option
        >
      </select>
    </label>
  {/if}
  {#if hasRainbow}
    <Switch
      class="my-2"
      id="keyboard-effect-rainbow"
      title="Rainbow"
      bind:checked={rainbow}
      disabled={busy}
    />
  {/if}
  {#if hasColor && !(hasRainbow && rainbow)}
    <div class="grid gap-1 text-sm">
      <span>Effect color</span>
      <ColorPicker
        label="{label} effect color"
        bind:value={hex}
        disabled={busy}
      />
    </div>
  {/if}
  {#if supportsFx}
    <label class="grid gap-1 text-sm">
      <span>FX</span>
      <select
        aria-label="Keyboard FX"
        class="h-9 min-w-36 rounded-md border bg-background px-2 text-sm"
        disabled={!current.available}
        bind:value={() => fx, (value) => (fxByPreset[he36FxSlot(mode)] = value)}
      >
        {#each he36RgbFxOptions as option, index (option)}
          <option value={index}>{option}</option>
        {/each}
      </select>
    </label>
  {/if}
  <Button size="sm" disabled={!dirty || busy} onclick={applyDraft}
    >Apply {label.toLowerCase()} effect</Button
  >
  {#if error}
    <p class="basis-full text-sm text-destructive" role="alert">{error}</p>
  {/if}
</fieldset>
