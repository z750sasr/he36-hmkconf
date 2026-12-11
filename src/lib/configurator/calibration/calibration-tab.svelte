<!--
This program is free software: you can redistribute it and/or modify it under
the terms of the GNU General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later
version.

This program is distributed in the hope that it will be useful, but WITHOUT
ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS
FOR A PARTICULAR PURPOSE. See the GNU General Public License for more
details.

You should have received a copy of the GNU General Public License along with
this program. If not, see <https://www.gnu.org/licenses/>.
-->

<script lang="ts">
  import * as KeyboardEditor from "$lib/components/keyboard-editor"
  import { keyboardContext } from "$lib/keyboard"
  import type { HE36Calibration } from "$lib/libhmk/commands/he36-calibration"
  import type { WithoutChildren } from "$lib/utils"
  import type { ComponentProps } from "svelte"
  import { globalStateContext } from "../context.svelte"
  import { analogInfoQueryContext } from "../queries/analog-info-query.svelte"
  import AdaptiveCalibration from "./adaptive-calibration.svelte"
  import CalibrationKeyboard from "./calibration-keyboard.svelte"
  import CalibrationMenu from "./calibration-menu.svelte"
  import CalibrationMenubar from "./calibration-menubar.svelte"

  const {
    ...props
  }: WithoutChildren<ComponentProps<typeof KeyboardEditor.Root>> = $props()

  const { tab } = $derived(globalStateContext.get())
  const keyboard = keyboardContext.get()
  const { demo } = keyboard
  let calibration = $state<HE36Calibration | null>(null)
  let showReadings = $state(false)
  let capabilities = $state<Awaited<
    ReturnType<HE36Calibration["capabilities"]>
  > | null>(null)
  let probed = false

  $effect(() => {
    if (
      tab !== "calibration" ||
      demo ||
      !keyboard.metadata.he36Foundation ||
      probed
    )
      return
    const controller = keyboard.adaptiveCalibration?.()
    if (!controller) return
    probed = true
    void controller
      .capabilities()
      .then((result) => {
        capabilities = result
        calibration = controller
      })
      .catch(() => {
        // Older Foundation firmware does not answer this command.
      })
  })

  const analogInfoQuery = analogInfoQueryContext.get()

  $effect(() => {
    if (demo) return
    analogInfoQuery.enabled =
      tab === "calibration" && (!calibration || showReadings)
    return () => {
      analogInfoQuery.enabled = false
    }
  })
</script>

<KeyboardEditor.Root {...props}>
  {#if calibration && capabilities}
    <AdaptiveCalibration
      api={calibration}
      {capabilities}
      bind:showReadings
      active={tab === "calibration"}
    />
  {:else}
    <KeyboardEditor.Pane>
      <CalibrationKeyboard />
      <CalibrationMenubar />
    </KeyboardEditor.Pane>
    <KeyboardEditor.Handle />
    <KeyboardEditor.Pane>
      <KeyboardEditor.Container>
        <CalibrationMenu />
      </KeyboardEditor.Container>
    </KeyboardEditor.Pane>
  {/if}
</KeyboardEditor.Root>
