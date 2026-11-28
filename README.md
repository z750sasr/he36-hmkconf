# HE36 HMK Configurator

This is the HE36-focused version of [hmkconf](https://github.com/peppapighs/hmkconf), a browser configurator for libhmk keyboards. We used it while bringing an HE36 back after its factory firmware was overwritten. The firmware and the browser evolved together. Every time the board gained a new setting, we needed a dependable way to see it, edit it, and check what survived a restart.

## From first connection to daily use

The early work was mostly about getting a stable WebHID connection. Once the board was talking to the browser, we added the 36-key layout, named profiles, per-key calibration, and controls for actuation and Rapid Trigger. The browser can follow the profile selected on the keyboard. You can still choose another profile to edit between hardware profile changes.

Lighting eventually needed more than a color picker. The keyboard and lightbar now have separate controls for presets, brightness, direction, and speed. The keyboard can use custom colors, Fn-layer palettes, and travel-sensitive overlays. If the firmware advertises it, the lightbar offers speed 1.5 between its two slowest settings.

The firmware also gained a dedicated USB Recovery mode. The recovery page sends the Foundation application and waits for verification. Recovery revision 0x0102 lets you restart from the page. The [firmware journal](https://github.com/z750sasr/he36-reloaded) has the board bring-up and recovery history.

## Run it locally

Use a current Node.js release and desktop Edge or Chrome for WebHID. Run these commands from the configurator checkout.

    npm install
    npm run dev

Open [http://localhost:5173](http://localhost:5173) and select **Connect Keyboard**. **Try Demo** opens the editor without a device. The landing page loads the device driver and editor after you choose a keyboard, so the first page stays lighter.

Run the type checks and production build before sharing changes.

    npm run check
    npm run build

## Set up a Quick Macro

Open **Advanced Keys → Macros**, pick a key, and open its macro setup. **Quick Macro** converts the text into individual key actions. It adds and releases Shift for capital letters and punctuation such as `!`, `@`, and `?`. The delay sets the pause after each typed character. Use the US keyboard layout with Caps Lock off and hold the assigned key until playback finishes.

Select an existing action to insert after it, or leave the list unselected to append. Use the grip beside an action to drag it to another position. You can also focus a grip and use **Alt + Up/Down**. The macro list uses the keyboard's shared action capacity, so the editor checks available slots before inserting.

## Apply, save, and recover

**Apply** sends changes for the selected lighting zone. **Save to keyboard** commits profile settings on the device. For an application update, choose **Enter USB recovery** in Settings, connect to the recovery device, and select the Foundation he36_hmk.bin. Wait for **Firmware verified** before restarting. The exact controls available depend on the firmware installed on the keyboard.
