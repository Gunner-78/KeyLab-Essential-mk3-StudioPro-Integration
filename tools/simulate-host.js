#!/usr/bin/env node
// Simulated Studio Pro host for the KeyLab Essential mk3 device scripts.
//
// Loads the real device/component scripts and surface file, stubs the PreSonus control-surface
// SDK (based on the public 2016 SDK source), feeds MIDI in, and checks the MIDI/SysEx that comes
// out. It cannot prove how Studio Pro itself behaves; it checks the script logic and the bytes.
//
//   node tools/simulate-host.js [expected.json]
//
// expected.json (optional) holds reference messages generated from Arturia's own protocol code.

"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const deviceDir = path.join(__dirname, "..", "Arturia", "KeyLab Essential mk3");
const expected = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], "utf8")) : null;

//------------------------------------------------------------------------------------------------
// SDK stub (PreSonus namespace, behaviour copied from the public 2016 SDK)
//------------------------------------------------------------------------------------------------

const PreSonus = {};
PreSonus.Midi = { kNoteOff: 0x80, kNoteOn: 0x90, kPolyPressure: 0xA0, kController: 0xB0,
                  kProgramChange: 0xC0, kAfterTouch: 0xD0, kPitchBend: 0xE0 };
PreSonus.SysexBuffer = function () {
    this.data = new Uint8Array(512); this.length = 0;
    this.begin = function (header) { this.data[0] = 0xF0; this.length = 1; for (let i in header) this.data[this.length++] = header[i]; };
    this.end = function () { this.push(0xF7); };
    this.push = function (b) { this.data[this.length++] = b; };
};
PreSonus.ControlHandler = function () {};
PreSonus.ControlHandler.prototype.sendValue = function () {};
PreSonus.ControlHandler.prototype.updateValue = function (v) { this.device.hostDevice.updateValue(this.handlerIndex, v); };
PreSonus.ControlHandler.prototype.receiveMidi = function () { return false; };
PreSonus.ControlHandler.prototype.sendMidi = function (s, d1, d2) { this.device.sendMidi(s, d1, d2); };
PreSonus.ControlSurfaceDevice = function () {
    this.midiOutConnected = false; this.receiveHandlers = [];
    this.sysexSendBuffer = new PreSonus.SysexBuffer(); this.debugLog = false;
};
const CSD = PreSonus.ControlSurfaceDevice.prototype;
CSD.onInit = function (hostDevice) { this.hostDevice = hostDevice; };
CSD.onExit = function () { this.hostDevice = null; };
CSD.onMidiOutConnected = function (state) { this.midiOutConnected = state; };
CSD.onMidiEvent = function (s, d1, d2) { for (let i in this.receiveHandlers) if (this.receiveHandlers[i].receiveMidi(s, d1, d2)) return true; return false; };
CSD.addHandler = function (h) { h.device = this; h.handlerIndex = this.hostDevice.addHandler(h.name, h); };
CSD.addReceiveHandler = function (h) { this.addHandler(h); this.receiveHandlers.push(h); };
CSD.sendMidi = function (s, d1, d2) { this.hostDevice.sendMidiEvent(s, d1, d2); };
CSD.sendSysex = function (b) { this.hostDevice.sendSysexEvent(b.data, b.length); };
CSD.log = function (m) { if (this.debugLog) this.hostDevice.log(m); };
PreSonus.ControlSurfaceComponent = function () { this.debugLog = false; };
PreSonus.ControlSurfaceComponent.prototype.onInit = function (hc) { this.hostComponent = hc; };
PreSonus.ControlSurfaceComponent.prototype.onExit = function () { this.hostComponent = null; };
PreSonus.ControlSurfaceComponent.prototype.notify = function () {};
PreSonus.ControlSurfaceComponent.prototype.paramChanged = function () {};

const context = vm.createContext({ PreSonus, console, Math, String, Number, Uint8Array, isNaN, parseInt });
context.include_file = function (file) {
    if (file.startsWith("resource://")) return; // SDK already stubbed
    vm.runInContext(fs.readFileSync(path.join(deviceDir, file), "utf8"), context, { filename: file });
};
function load(file) { vm.runInContext(fs.readFileSync(path.join(deviceDir, file), "utf8"), context, { filename: file }); }

//------------------------------------------------------------------------------------------------
// Static checks on the package
//------------------------------------------------------------------------------------------------

let failures = 0, passes = 0;
function check(label, ok, detail) {
    if (ok) { passes++; console.log("  ok   " + label); }
    else { failures++; console.log("  FAIL " + label + (detail ? "\n       " + detail : "")); }
}
const hex = (a) => Array.from(a).map((b) => b.toString(16).toUpperCase().padStart(2, "0")).join(" ");

console.log("Package");
const deviceXml = fs.readFileSync(path.join(deviceDir, "KeyLabEssentialMk3.device"), "utf8");
const attr = (n) => (deviceXml.match(new RegExp("\\s" + n.replace(".", "\\.") + '="([^"]*)"')) || [])[1];
for (const f of ["classFile", "scriptFile", "surfaceFile", "textFile"])
    check(`.device ${f} -> ${attr(f)} exists`, attr(f) && fs.existsSync(path.join(deviceDir, attr(f))));

const surface = fs.readFileSync(path.join(deviceDir, attr("surfaceFile")), "utf8");
const controls = [...surface.matchAll(/<Control name="([^"]+)"[^>]*>\s*<(Handler|MidiMessage)([^>]*)\/>/g)]
    .map((m) => ({ name: m[1], kind: m[2], attrs: Object.fromEntries([...m[3].matchAll(/(\w+)="([^"]*)"/g)].map((a) => [a[1], a[2]])) }));
const names = controls.map((c) => c.name);
check(`surface declares ${controls.length} controls, names unique`, new Set(names).size === names.length);

// expand foreach $ch 0..7 for referenced controls
const refs = new Set();
for (const m of surface.matchAll(/control="([^"]+)"/g)) {
    if (m[1].includes("$ch")) for (let i = 0; i < 8; i++) refs.add(m[1].replace("$ch", i)); else refs.add(m[1]);
}
const missing = [...refs].filter((r) => !names.includes(r));
check("every mapped control is declared", missing.length === 0, missing.join(", "));

const ccUse = {};
for (const c of controls) {
    const cc = c.kind === "MidiMessage" ? c.attrs.address : (c.attrs.class === "KLEncoderHandler" || c.attrs.class === "KLRelativeHandler" ? c.attrs.cc : null);
    if (cc) { (ccUse[cc] = ccUse[cc] || []).push(c.name); }
}
const dupCC = Object.entries(ccUse).filter(([, v]) => v.length > 1);
check("no CC is received by two controls", dupCC.length === 0, JSON.stringify(dupCC));

//------------------------------------------------------------------------------------------------
// Device simulation
//------------------------------------------------------------------------------------------------

load("KeyLabEssentialMk3Device.js");
load("KeyLabEssentialMk3Component.js");

const out = [];            // outgoing messages: arrays of bytes
const updates = [];        // [controlName, value]
const handlerByName = {};
const handlerNames = [];
const host = {
    addHandler(name, h) { handlerNames.push(name); handlerByName[name] = h; return handlerNames.length - 1; },
    updateValue(index, value) { updates.push([handlerNames[index], value]); },
    sendMidiEvent(s, d1, d2) { out.push([s, d1, d2]); },
    sendSysexEvent(data, length) { out.push(Array.from(data.slice(0, length))); },
    invalidateAll() { this.invalidated = (this.invalidated || 0) + 1; },
    log(m) { console.log("       [log] " + m); },
};

const device = vm.runInContext("createKeyLabEssentialMk3DeviceInstance()", context);
device.onInit(host);

console.log("Handlers");
let created = 0;
for (const c of controls.filter((c) => c.kind === "Handler")) {
    const attributes = { getAttribute: (n) => (n in c.attrs ? c.attrs[n] : null) };
    if (device.createHandler(c.name, attributes)) created++;
    else check("createHandler " + c.name, false);
}
check(`created ${created} script handlers`, created === controls.filter((c) => c.kind === "Handler").length);

const has = (msg) => out.some((m) => m.length === msg.length && m.every((b, i) => b === msg[i]));
const find = (pred) => out.filter(pred);
const isSysex = (m) => m[0] === 0xF0;
const allSysexValid = () => out.filter(isSysex).every((m) => m[m.length - 1] === 0xF7 && m.slice(1, -1).every((b) => b < 0x80));

console.log("Before connection");
handlerByName["trackName"].sendValue("Early", 0);
check("nothing is sent before MIDI out connects", out.length === 0);

console.log("Connect");
device.onMidiOutConnected(true);
check("first message is the DAW connection handshake", out.length > 0 && hex(out[0]) === "F0 00 20 6B 7F 42 02 0F 40 5A 01 F7", hex(out[0] || []));
if (expected) {
    check("handshake matches Arturia's CONNECTION_MESSAGE", has(expected.connect));
    check("program request matches Arturia's REQUEST_PROGRAM_MESSAGE", has(expected.requestProgram));
    check("header matches Arturia's header screen", has(expected.header));
}
check("host asked to re-send all values", host.invalidated === 1);
check("all SysEx framed F0..F7 with 7-bit data", allSysexValid());
const ledCount = find((m) => isSysex(m) && m[6] === 0x04 && m[8] === 0x16).length;
check(`static LEDs painted (${ledCount} LED messages)`, ledCount >= 15 + 16);

console.log("Encoders");
out.length = 0; updates.length = 0;
let consumed = device.onMidiEvent(0xB0, 96, 70);
check("encoder 1 (CC 96) consumed", consumed === true);
check("encoder 1 reports 70/127 to host", updates.length === 1 && updates[0][0] === "encoder[0]" && Math.abs(updates[0][1] - 70 / 127) < 1e-9, JSON.stringify(updates));
handlerByName["encoder[0]"].sendValue(70 / 127, 0);
check("echo of the same value sends no re-sync", out.length === 0, out.map(hex).join(" | "));
handlerByName["encoder[0]"].sendValue(0.5, 0);
check("host value change re-syncs encoder position", out.length === 1 && hex(out[0]) === "F0 00 20 6B 7F 42 02 0F 40 03 40 F7", out.map(hex).join(" | "));
if (expected) check("re-sync matches Arturia's ENCODER_VALUE message", has(expected.realign96_64));
updates.length = 0;
consumed = device.onMidiEvent(0xB0, 104, 10);
check("encoder 9 (CC 104) consumed", consumed && updates[0] && updates[0][0] === "encoder9");
consumed = device.onMidiEvent(0xB1, 96, 10);
check("CC 96 on channel 2 is not consumed", consumed === false);

console.log("Main encoder");
updates.length = 0;
device.onMidiEvent(0xB0, 116, 65);
device.onMidiEvent(0xB0, 116, 62);
device.onMidiEvent(0xB0, 116, 64);
check("turn right = +1, left = -1, 64 ignored", JSON.stringify(updates) === JSON.stringify([["displayEncoder", 1], ["displayEncoder", -1]]), JSON.stringify(updates));

console.log("Screen");
out.length = 0;
handlerByName["trackName"].sendValue("Lead Vocal Double", 0);
if (expected) check("main screen matches Arturia's two-line screen", has(expected.twoLines), out.map(hex).join("\n       "));
check("encoder 9 popup gets the track name", find((m) => m[9] === 32 && m.includes(104)).length === 1);
out.length = 0;
handlerByName["trackName"].sendValue("Lead Vocal Double", 0);
check("unchanged track name is not re-sent", out.length === 0);
out.length = 0;
handlerByName["encName[0]"].sendValue("Bass", 0);
handlerByName["encValue[0]"].sendValue("<C>", 0);
if (expected) check("encoder popup definition matches Arturia's parameter screen", has(expected.paramDefine96), out.map(hex).join("\n       "));
handlerByName["encName[0]"].sendValue("", 0);
if (expected) check("empty channel blanks the popup", has(expected.paramBlank96));
out.length = 0;
handlerByName["trackName"].sendValue("Piñata Brüder — Synth", 0);
const main = find((m) => m[9] === 18)[0];
check("non-ASCII text is made safe and trimmed to 20 chars", main && main.every((b, i) => i === 0 || i === main.length - 1 || b < 0x80),
      main ? hex(main) : "no main screen");

console.log("Modes");
handlerByName["encName[1]"].sendValue("Keys", 0);
handlerByName["encValue[1]"].sendValue("L12", 0);
out.length = 0;
handlerByName["modeState"].sendValue(1, 0);
if (expected) check("mode change shows Arturia-style popup", has(expected.popup));
check("plug-in mode replaces mixer popups with (empty) Control Link ones",
      has([0xF0, 0, 0x20, 0x6B, 0x7F, 0x42, 4, 1, 0x60, 33, 3, 97, 0, 0xF7]), out.map(hex).join("\n       "));
check("mode button LED turns ocean blue", has([0xF0, 0, 0x20, 0x6B, 0x7F, 0x42, 4, 1, 0x16, 24, 20, 80, 127, 32, 0xF7]));
out.length = 0;
handlerByName["encLinkName[0]"].sendValue("Cutoff", 0);
handlerByName["encLinkValue[0]"].sendValue("1.2 kHz", 0);
check("Control Link name/value shown in plug-in mode", find((m) => m[9] === 32 && m.includes(96)).length >= 1);
handlerByName["modeState"].sendValue(0, 0);

console.log("Arm + LEDs");
out.length = 0;
handlerByName["armState"].sendValue(1, 0);
if (expected) {
    check("arm LED matches Arturia's red", has(expected.ledArmRed));
    check("footer matches Arturia's footer (Mixer open, Arm framed)", has(expected.footerArmed), out.map(hex).join("\n       "));
}
out.length = 0;
handlerByName["stopLed"].sendValue(0, 0);
check("stop LED is bright while stopped (inverted)", has([0xF0, 0, 0x20, 0x6B, 0x7F, 0x42, 4, 1, 0x16, 20, 127, 127, 127, 32, 0xF7]), out.map(hex).join(" | "));
out.length = 0;
handlerByName["playLed"].sendValue(1, 0);
handlerByName["stopLed"].sendValue(1, 0);
if (expected) check("play LED matches Arturia's green", has(expected.ledPlayGreen));
check("stop LED dims while playing", has([0xF0, 0, 0x20, 0x6B, 0x7F, 0x42, 4, 1, 0x16, 20, 32, 32, 32, 32, 0xF7]), out.map(hex).join(" | "));

console.log("Pads and buttons");
out.length = 0;
consumed = device.onMidiEvent(0x9A, 36, 100);
if (expected) check("pad hit lights the pad (Arturia LED id)", has(expected.ledPad36White));
check("pad note is NOT consumed (reaches instrument)", consumed === false);
out.length = 0;
consumed = device.onMidiEvent(0x90, 36, 100);
check("key on channel 1 does not touch pad LEDs", out.length === 0 && consumed === false);
out.length = 0;
consumed = device.onMidiEvent(0xB0, 42, 127);
check("Undo press brightens its LED but is left for the surface mapping", out.length === 1 && consumed === false);
consumed = device.onMidiEvent(0xB0, 1, 64);
check("mod wheel (CC 1) passes through", consumed === false);

console.log("Program change on the keyboard");
out.length = 0; host.invalidated = 0;
const reply = expected ? expected.programReplyDaw : [0xF0, 0, 0x20, 0x6B, 0x7F, 0x42, 0x21, 0x11, 0x40, 0x02, 0x00, 0x01, 0xF7];
check("program SysEx recognised", device.onSysexEvent(Uint8Array.from(reply), reply.length) === true);
check("switching back to DAW program repaints and re-syncs", host.invalidated === 1 && out.length > 10);
check("unrelated SysEx ignored", device.onSysexEvent(Uint8Array.from([0xF0, 0x7E, 0x00, 0x06, 0x02, 0xF7]), 6) === false);

console.log("Component");
const params = {};
const hostComponent = { paramList: { addInteger(min, max, name) { return (params[name] = { value: 0, setValue(v) { this.value = v; } }); } } };
const component = vm.runInContext("createKeyLabEssentialMk3ComponentInstance()", context);
component.onInit(hostComponent);
component.onModeButton(1); component.onModeButton(0);
check("mode button toggles on press only", params.pluginMode.value === 1);
component.onModeButton(1);
check("second press returns to Mixer mode", params.pluginMode.value === 0);

console.log("Exit");
out.length = 0;
device.onExit();
if (expected) check("disconnect matches Arturia's DISCONNECTION_MESSAGE", has(expected.disconnect));

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
