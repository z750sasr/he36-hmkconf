# HE36 HMK Configurator

This is the HE36-focused version of [hmkconf](https://github.com/peppapighs/hmkconf), a browser configurator for libhmk keyboards. We used it while bringing an HE36 back after its factory firmware was overwritten. The firmware and the browser evolved together. Every time the board gained a new setting, we needed a dependable way to see it, edit it, and check what survived a restart.

## From first connection to daily use

The early work was mostly about getting a stable WebHID connection. Once the board was talking to the browser, we added the 36-key layout, named profiles, per-key calibration, and controls for actuation and Rapid Trigger. The profile picker shows which profile is active on the keyboard and lets you inspect the settings for each saved profile.

Lighting eventually needed more than a color picker. The keyboard and lightbar now have separate controls for presets, brightness, direction, and speed. The keyboard can use custom colors, Fn-layer palettes, and travel-sensitive overlays.

The firmware also gained a dedicated USB Recovery mode. The recovery page sends the Foundation application and waits for verification. Recovery revision 0x0102 lets you restart from the page. The [firmware journal](https://github.com/z750sasr/he36-reloaded) has the board bring-up and recovery history.

## Run it locally

Use a current Node.js release and desktop Edge or Chrome for WebHID. Run these commands from the configurator checkout.

    npm install
    npm run dev

Open [http://localhost:5173](http://localhost:5173) and select **Connect Keyboard**. **Try Demo** opens the editor without a device. The landing page loads the device driver and editor after you choose a keyboard, so the first page stays lighter.

Run the type checks and production build before sharing changes.

    npm run check
    npm run build

## Set up a macro

Open **Advanced Keys**, choose **Macro**, and assign it to a key. In the setup panel, use **Add** to build the sequence one action at a time. Choose whether each action presses, taps, or releases its binding, then set its delay in milliseconds. Hold the assigned key until playback finishes.

## Apply, save, and recover

**Apply** sends changes for the selected lighting zone. **Save to keyboard** commits profile settings on the device. For an application update, choose **Enter USB recovery** in Settings, connect to the recovery device, and select the Foundation he36_hmk.bin. Wait for **Firmware verified** before restarting. The exact controls available depend on the firmware installed on the keyboard.
Name    ProcessId
----    ---------
git.exe     16552
git.exe     11356


