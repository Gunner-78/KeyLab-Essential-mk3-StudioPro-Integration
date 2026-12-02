# Arturia KeyLab Essential mk3 → Fender Studio Pro 8

A community integration script that turns the KeyLab Essential mk3 (49, 61 or 88) into a real
Studio Pro controller, the way Arturia's own scripts do for Live, Logic, Cubase, Bitwig and FL
Studio. It works on **macOS and Windows 11**, because the scripts are plain JavaScript and XML
that run inside Studio Pro. The same files should also load in Studio One 6 and 7.

> Community project. Not affiliated with or endorsed by Arturia or Fender.

## What you get

- **Mixer mode:** knobs 1–8 control pan and faders 1–8 control volume for 8 channels. Context
  buttons 3 and 4 page through the mixer 8 channels at a time.
- **Plug-in mode:** knobs and faders 1–8 are released from the mixer and only drive what you
  assign with **Control Link**.
- **Selected track:** knob 9 controls pan and fader 9 controls volume of whatever track is
  selected.
- **Screen:** shows the current mode and the selected track's name. Icons sit above the four
  context buttons. Touch a knob or fader and the screen shows its channel name and value (or
  the Control Link parameter in Plug-in mode).
- **Transport and commands:** Play/Pause, Stop, Record, Loop, Rewind, Forward, Metronome, Tap
  Tempo, Save, Quantize, Undo and Redo.
- **RGB feedback:** Play, Stop, Record, Loop, Metronome, Mode and Arm follow Studio Pro's state.
  Pads light while you hit them, and other buttons brighten while held.
- **Endless knobs don't jump:** when a value changes in Studio Pro (mouse, automation, banking),
  the script re-syncs the knob's position on the keyboard.
- **Keys, wheels, pedal and pads still play your instruments normally.** Only the DAW controls
  are kept away from your instrument tracks.

## Install
[![Download Here](https://img.shields.io/badge/Download-Here-brightgreen?style=for-the-badge&logo=github)](https://github.com/Gunner-78/KeyLab-Essential-mk3-StudioPro-Integration/archive/refs/heads/main.zip) 
1. **Quit Studio Pro.** It only reads device files at startup.
2. Run the installer:
   - **macOS:** double-click `install-mac.command`. If macOS blocks it, right-click it, choose
     **Open** and confirm.
   - **Windows 11:** double-click `install-windows.bat`.

   The installer copies the folder `Arturia/KeyLab Essential mk3` into every Studio Pro /
   Studio One profile it finds. To do it by hand, copy that folder into:

   | OS | Folder |
   |----|--------|
   | macOS | `~/Library/Application Support/Fender/Studio Pro 8/User Devices/Arturia/` |
   | Windows | `%APPDATA%\Fender\Studio Pro 8\User Devices\Arturia\` |

## Set up in Studio Pro

1. On the keyboard, press **Prog** until the screen shows **DAW**. You can also hold Prog and
   press the matching pad.
2. In Studio Pro, open **Preferences** (macOS, ⌘,) or **Options** (Windows) and go to
   **External Devices**.
3. **Remove any existing entry that uses the KeyLab**, such as a "New Keyboard" or a Mackie
   Control entry. Two devices on the same port fight each other.
4. Click **Add…** and choose **Arturia → KeyLab Essential mk3**.
5. Set **Receive From** and **Send To** to the port ending in **"mk3 MIDI"**, for example
   `KL Essential 49 mk3 MIDI`. Don't use the MCU/HUI, DIN THRU or ALV ports.
6. Tick **Default Instrument Input** if this is your main keyboard, then click **OK**.

The screen should change to **Mixer / *track name*** and the transport buttons should light up.

## Control map

| Control | Mixer mode | Plug-in mode |
|---|---|---|
| Knobs 1–8 | Pan of channels 1–8 in the bank | Control Link only |
| Faders 1–8 | Volume of channels 1–8 in the bank | Control Link only |
| Knob 9 / Fader 9 | Pan / Volume of the selected track | same |
| Context 1 (under screen) | Switch to Plug-in mode (LED white) | Back to Mixer mode (LED blue) |
| Context 2 | Record-arm the selected track (LED red when armed) | same |
| Context 3 / 4 | Bank ◀ / ▶ (8 channels) | same |
| Main encoder turn | Previous / next track | same |
| Main encoder push | Open / close the selected track's instrument | same |
| Part | Show / hide the Console | same |
| Loop · Rewind · Forward · Metronome | Toggle Loop · Rewind · Forward · Click | |
| Stop · Play · Record · Tap | Stop · Play/Pause · Record · Tap Tempo | |
| Save · Quant · Undo · Redo | Save · Quantize · Undo · Redo | |
| Pads, Bank button, keys, wheels, pedal | Play your instrument (firmware handles Bank A/B) | |

### Using Control Link (Plug-in mode)

1. Open a plug-in or instrument window.
2. Move a knob or fader. It appears in the Control Link area at the top of the plug-in window.
3. Click the parameter you want. Studio Pro remembers this mapping for that plug-in.
4. Press **Context 1** to switch to Plug-in mode, so the knobs stop changing pan when the
   plug-in window loses focus.

## Customizing

Everything is plain text. Quit Studio Pro, edit, and restart.

- **Change what a button does:** edit the `<Command … command.category="…" command.name="…"/>`
  lines in `KeyLabEssentialMk3.surface.xml`. Category and name are the same as in
  **Keyboard Shortcuts**. For example, change `Rewind`/`Forward` to `Rewind Bar`/`Forward Bar`
  to jump one bar per press.
- **Use fader 9 as the main output:** replace the two `fader9`/`encoder9` `Value` lines in the
  `FollowBank` strip with a `<Bank target="MasterBank"><Strip><Value control="fader9"
  param="volume"/></Strip></Bank>` block.
- **Turn features off:** edit `KLConfig` at the top of `KeyLabEssentialMk3Device.js`. Set
  `display`, `buttonLeds`, `padLeds` or `padFeedback` to `false`.

## Test status: please read

This was built and checked **without running inside Studio Pro**:

- **Verified:** all MIDI and SysEx the script sends match Arturia's own protocol code for this
  keyboard byte for byte. That covers the handshake, screen, LEDs, encoder sync and program
  detection. The device logic passes 50 automated checks in a simulated host
  (`tools/simulate-host.js`).
- **Based on working community devices:** the file layout, SDK includes, the Studio Pro 8
  profile path, and the XML elements (`ScrollBank`, `FollowBank`, `GenericMapping`, `Command`,
  `Invoke`, `ParamVariant`). Every command name was checked against Studio Pro's command list.
- **Needs confirming on your machine.** These are the most likely things to need a tweak:
  1. **Screen text.** Track and parameter names depend on Studio Pro passing text to script
     handlers. If the LEDs work but the screen stays blank or shows numbers, set
     `display: false` and note what you saw.
  2. **Mode switching.** If Context 1 changes the LED but the knobs keep controlling pan in
     Plug-in mode, the `ParamVariant` block needs adjusting.
  3. **Rewind and Forward.** Each press triggers the command once; holding doesn't repeat.

### First-run checklist

1. The screen shows **Mixer** and a track name, and Stop is lit white.
2. Play lights green, and Stop dims while playing.
3. Fader 1 moves channel 1's volume. Knob 1 moves its pan with no jump after you drag pan with
   the mouse.
4. Context 3 / 4 page the faders to channels 9–16.
5. Context 1 turns the Mode LED blue. Knob 1 now leaves pan alone.
6. Keys and pads still play an instrument track, and the knobs don't write CC data into your
   parts.

## Troubleshooting

- **"KeyLab Essential mk3" isn't in Add… →** Quit Studio Pro completely, check the folder
  location above, and restart.
- **Nothing responds →** Make sure the keyboard is in the **DAW** program and both ports are set
  to the "mk3 MIDI" port. In Arturia's MIDI Control Center, also check that nothing has remapped
  the DAW program.
- **A "Scripting Error" dialog →** Note the message and the file and line it names. Setting
  `debug: true` in `KLConfig` adds log output from the device script.
- **Transport works but the knobs don't →** You're probably in Arturia or User mode. Press Prog
  until the screen shows DAW.

## For developers

`tools/simulate-host.js` loads the real scripts with a stub of the PreSonus control-surface SDK,
feeds MIDI in, and checks the output:

```
node tools/simulate-host.js tools/arturia-expected.json
```

`tools/arturia-expected.json` holds reference messages generated by running Arturia's own
protocol code (`midi.py` from the KeyLab_Essential_mk3 remote script that ships with Ableton
Live).

Protocol source: Arturia's KeyLab_Essential_mk3 script for Ableton Live 11.3+/12. The control
surface file format and SDK usage are based on community Studio One devices (APC mini mk2,
Launchkey Mini MK3, studio-one-mcp for Studio Pro 8).
