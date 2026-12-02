//************************************************************************************************
//
// Arturia KeyLab Essential mk3 - Fender Studio Pro 8 / Studio One integration
// Filename    : KeyLabProtocol.js
// Description : MIDI / SysEx constants and message builders for the keyboard's "DAW" program.
//
// The values below come from Arturia's own DAW-program integration for this keyboard (the
// KeyLab_Essential_mk3 remote script that ships with Ableton Live 11.3+/12). Everything is
// sent and received on the keyboard's main USB port ("KL Essential xx mk3 MIDI" /
// "KeyLab Essential xx mk3 MIDI"), MIDI channel 1, except the pads (channel 11).
//
// Community project - not affiliated with or endorsed by Arturia or Fender.
//
//************************************************************************************************

var KLProtocol = {

    //--------------------------------------------------------------------------------------------
    // Incoming controls (DAW program) - all Control Change on MIDI channel 1
    //--------------------------------------------------------------------------------------------

    kChannel: 0,                    // MIDI channel 1 (0-based)

    kEncoderCC:  [96, 97, 98, 99, 100, 101, 102, 103],     // Encoders 1-8 (absolute, endless)
    kEncoder9CC: 104,                                      // Encoder 9 (right of the faders)
    kFaderCC:    [105, 106, 107, 108, 109, 110, 111, 112], // Faders 1-8
    kFader9CC:   113,                                      // Fader 9

    kDisplayEncoderCC:      116,    // Main (display) encoder, relative: 64 +/- n
    kDisplayEncoderClickCC: 117,    // Main encoder push
    kBankCC: 118,                   // Pad Bank button (handled by the keyboard firmware)
    kPartCC: 119,                   // Part button

    // Transport + command buttons (127 = press, 0 = release)
    kStopCC: 20, kPlayCC: 21, kRecordCC: 22, kTapCC: 23,
    kLoopCC: 24, kRewindCC: 25, kForwardCC: 26, kMetronomeCC: 27,
    kSaveCC: 40, kQuantizeCC: 41, kUndoCC: 42, kRedoCC: 43,
    kContextCC: [44, 45, 46, 47],   // The four buttons under the screen

    // Pads in the DAW program: notes on MIDI channel 11 (0-based 10).
    kPadChannels: [10, 9],          // 11 per Arturia's script; 10 accepted as a fallback
    kPadNotes: [36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51],

    //--------------------------------------------------------------------------------------------
    // SysEx (bytes exclude the F0 / F7 framing)
    //--------------------------------------------------------------------------------------------

    kSysexHeader: [0x00, 0x20, 0x6B, 0x7F, 0x42],          // Arturia, KeyLab Essential mk3

    kDisplayCmd: [0x04, 0x01, 0x60],
    kLedCmd:     [0x04, 0x01, 0x16],
    kEncoderValueCmd: [0x02, 0x0F, 0x40],
    kProgramReplyCmd: [0x21, 0x11, 0x40, 0x02, 0x00],     // reply / notification: <program byte>
    kDawProgramByte: 1,

    // Button CC -> LED id
    kButtonLedId: {
        20: 20, 21: 21, 22: 22, 23: 23,      // Stop, Play, Record, Tap
        24: 16, 25: 17, 26: 18, 27: 19,      // Loop, Rewind, Forward, Metronome
        40: 12, 41: 13, 42: 14, 43: 15,      // Save, Quantize, Undo, Redo
        44: 24, 45: 25, 46: 26, 47: 27,      // Context buttons 1-4
        119: 7                               // Part
    },

    // Pad note -> LED id
    kPadLedId: {
        36: 32, 37: 33, 38: 34, 39: 35, 40: 28, 41: 29, 42: 30, 43: 31,
        44: 40, 45: 41, 46: 42, 47: 43, 48: 36, 49: 37, 50: 38, 51: 39
    },

    // Screen ids
    kScreenHeader: 1,
    kScreenFooter: 3,
    kScreenTwoLines: 18,
    kScreenPopup: 23,
    kScreenParamDefine: 32,
    kScreenParamBlank: 33,

    kLine1Width: 11,
    kLine2Width: 20,

    // Footer icons (under the four context buttons)
    kIcon: { NONE: 0, LIVE: 71, MIXER: 63, ARM: 66, DOWN: 57, UP: 58, LEFT: 59, RIGHT: 60 },
    kIconState: { UNFRAMED: 0, CLOSED: 1, OPENED: 2, FRAMED: 3 },

    // RGB colors (7-bit), same palette as Arturia's integration
    kColor: {
        OFF:         [0, 0, 0],
        WHITE:       [127, 127, 127],
        WHITE_HALF:  [32, 32, 32],
        RED:         [127, 0, 0],
        RED_HALF:    [32, 0, 0],
        GREEN:       [0, 127, 0],
        GREEN_HALF:  [0, 32, 0],
        YELLOW:      [127, 72, 0],
        YELLOW_HALF: [32, 24, 0],
        OCEAN:       [20, 80, 127],
        OCEAN_HALF:  [5, 20, 32],
        AMBER:       [127, 50, 0],
        AMBER_HALF:  [20, 5, 0]
    },
    kLedSolid: 32,
    kLedBlink: 2,

    //--------------------------------------------------------------------------------------------
    // Builders - each returns an array of 7-bit data bytes (no F0/F7)
    //--------------------------------------------------------------------------------------------

    connection: function (connected)
    {
        return KLProtocol.kSysexHeader.concat([0x02, 0x0F, 0x40, 0x5A, connected ? 1 : 0]);
    },

    requestProgram: function ()
    {
        return KLProtocol.kSysexHeader.concat([0x01, 0x11, 0x40, 0x02]);
    },

    led: function (ledId, rgb, blink)
    {
        return KLProtocol.kSysexHeader.concat(KLProtocol.kLedCmd,
            [ledId, rgb[0] & 0x7F, rgb[1] & 0x7F, rgb[2] & 0x7F,
             blink ? KLProtocol.kLedBlink : KLProtocol.kLedSolid]);
    },

    // Re-sync an endless encoder's internal position (encoders 96..104 only)
    encoderValue: function (cc, value)
    {
        return KLProtocol.kSysexHeader.concat(KLProtocol.kEncoderValueCmd,
            [cc - 93, Math.max(0, Math.min(127, Math.round(value)))]);
    },

    // Main two-line screen
    twoLines: function (line1, line2)
    {
        return KLProtocol.kSysexHeader.concat(KLProtocol.kDisplayCmd, [KLProtocol.kScreenTwoLines],
            [1], KLProtocol.ascii(line1, KLProtocol.kLine1Width), [0],
            [2], KLProtocol.ascii(line2, KLProtocol.kLine2Width), [0]);
    },

    header: function (text)
    {
        return KLProtocol.kSysexHeader.concat(KLProtocol.kDisplayCmd, [KLProtocol.kScreenHeader],
            [1, 0, 0], [2], KLProtocol.ascii(text, KLProtocol.kLine2Width), [0]);
    },

    // icons: array of 4 [type, state] pairs
    footer: function (icons)
    {
        var bytes = KLProtocol.kSysexHeader.concat(KLProtocol.kDisplayCmd, [KLProtocol.kScreenFooter]);
        for (var i = 0; i < 4; i++)
        {
            var icon = icons[i] || [0, 0];
            var base = 16 * (i + 1);
            bytes.push(base, icon[1] & 0x7F, 0, base + 2, icon[0] & 0x7F, 0);
        }
        return bytes;
    },

    popup: function (line1, line2)
    {
        var bytes = KLProtocol.kSysexHeader.concat(KLProtocol.kDisplayCmd, [KLProtocol.kScreenPopup],
            [1], KLProtocol.ascii(line1, KLProtocol.kLine2Width), [0]);
        if (line2)
            bytes = bytes.concat([2], KLProtocol.ascii(line2, KLProtocol.kLine2Width), [0]);
        return bytes;
    },

    // Tells the keyboard what to show when a knob/fader is touched (shown by the firmware)
    paramDefine: function (cc, name, value)
    {
        return KLProtocol.kSysexHeader.concat(KLProtocol.kDisplayCmd, [KLProtocol.kScreenParamDefine],
            [1], KLProtocol.ascii(name, KLProtocol.kLine1Width), [0],
            [2], KLProtocol.ascii(value, KLProtocol.kLine2Width), [0],
            [3, cc, 0]);
    },

    paramBlank: function (cc)
    {
        return KLProtocol.kSysexHeader.concat(KLProtocol.kDisplayCmd, [KLProtocol.kScreenParamBlank],
            [3, cc, 0]);
    },

    // Printable 7-bit ASCII, trimmed to the given width
    ascii: function (text, maxWidth)
    {
        var s = (text === undefined || text === null) ? "" : String(text);
        var out = [];
        for (var i = 0; i < s.length && out.length < maxWidth; i++)
        {
            var c = s.charCodeAt(i);
            if (c >= 0x20 && c < 0x7F)
                out.push(c);
            else if (c === 0xB0)            // degree / similar symbols -> skip
                continue;
            else if (c > 0x7F)
                out.push(0x3F);             // '?' for anything non-ASCII
        }
        // trim trailing spaces
        while (out.length > 0 && out[out.length - 1] === 0x20)
            out.pop();
        return out;
    },

    // Does a received SysEx (with or without F0) carry the program notification? Returns the
    // program byte, or -1.
    parseProgram: function (data, length)
    {
        var start = (length > 0 && data[0] === 0xF0) ? 1 : 0;
        var pattern = KLProtocol.kSysexHeader.concat(KLProtocol.kProgramReplyCmd);
        if (length < start + pattern.length + 1)
            return -1;
        for (var i = 0; i < pattern.length; i++)
            if (data[start + i] !== pattern[i])
                return -1;
        return data[start + pattern.length];
    }
};
