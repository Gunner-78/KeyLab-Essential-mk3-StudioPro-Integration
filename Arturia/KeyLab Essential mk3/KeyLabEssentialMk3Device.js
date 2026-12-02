//************************************************************************************************
//
// Arturia KeyLab Essential mk3 - Fender Studio Pro 8 / Studio One integration
// Filename    : KeyLabEssentialMk3Device.js
// Description : MIDI-level device script. Talks the keyboard's DAW-program protocol:
//               connect handshake, RGB button/pad LEDs, the screen, and endless-encoder sync.
//
// The host creates one instance through createKeyLabEssentialMk3DeviceInstance() (see the
// .device file) and calls createHandler() for every <Handler class="..."> in the surface file.
//
// Community project - not affiliated with or endorsed by Arturia or Fender.
//
//************************************************************************************************

include_file("resource://com.presonus.musicdevices/sdk/midiprotocol.js");
include_file("resource://com.presonus.musicdevices/sdk/controlsurfacedevice.js");
include_file("KeyLabProtocol.js");

//------------------------------------------------------------------------------------------------
// User options - set to false to switch a feature off if it misbehaves on your system.
//------------------------------------------------------------------------------------------------

var KLConfig =
{
    display: true,          // Track name, mode and knob/fader names on the keyboard's screen
    buttonLeds: true,       // Transport / command / context button colors
    padLeds: true,          // Idle colors for the 8 pads
    padFeedback: true,      // Light a pad while it is held
    headerText: "Studio Pro",
    debug: false            // Writes to the host's script log (hostDevice.log)
};

// Buttons that light up while held (they have no on/off state in the host)
var KLDevicePressFlash = [
    KLProtocol.kTapCC, KLProtocol.kRewindCC, KLProtocol.kForwardCC,
    KLProtocol.kSaveCC, KLProtocol.kQuantizeCC, KLProtocol.kUndoCC, KLProtocol.kRedoCC,
    KLProtocol.kContextCC[2], KLProtocol.kContextCC[3], KLProtocol.kPartCC
];

//------------------------------------------------------------------------------------------------
// Helpers
//------------------------------------------------------------------------------------------------

function klAttr(attributes, name, fallback)
{
    var value = attributes ? attributes.getAttribute(name) : null;
    if (value === null || value === undefined || value === "")
        return fallback;
    return value;
}

function klAttrInt(attributes, name, fallback)
{
    var value = klAttr(attributes, name, null);
    if (value === null)
        return fallback;
    if (typeof value === "number")
        return value;
    var text = String(value).trim();
    var parsed = text.charAt(0) === "#" ? parseInt(text.substring(1), 16) : parseInt(text, 10);
    return isNaN(parsed) ? fallback : parsed;
}

function klIsOn(value)
{
    if (typeof value === "number")
        return value > 0.5;
    if (typeof value === "boolean")
        return value;
    if (typeof value === "string")
        return value !== "" && value !== "0" && value.toLowerCase() !== "off";
    return !!value;
}

function klToText(value)
{
    if (value === undefined || value === null)
        return "";
    return String(value).trim();
}

//************************************************************************************************
// Control handlers
//************************************************************************************************

// Endless encoder that sends absolute 0-127. Receives the knob, and when the host value changes
// (automation, mouse, bank switch) re-syncs the knob's internal position so it never jumps.
class KLEncoderHandler extends PreSonus.ControlHandler
{
    constructor (name, cc, realign)
    {
        super ();
        this.name = name;
        this.cc = cc;
        this.realign = realign;
        this.lastPosition = -1;   // last position known to be on the hardware
    }

    receiveMidi (status, data1, data2)
    {
        if(status !== (PreSonus.Midi.kController | KLProtocol.kChannel) || data1 !== this.cc)
            return false;
        this.lastPosition = data2;
        this.updateValue (data2 / 127.0);
        return true;
    }

    sendValue (value, flags)
    {
        if(!this.realign || typeof value !== "number" || !this.device)
            return;
        var position = Math.round (Math.max (0, Math.min (1, value)) * 127);
        if(position === this.lastPosition)
            return;
        if(this.device.sendBytes (KLProtocol.encoderValue (this.cc, position)))
            this.lastPosition = position;
    }

    resetCache ()
    {
        this.lastPosition = -1;
    }
}

// The main (display) encoder: relative, 64 +/- n. Emits +1 / -1 steps for Command mappings.
class KLRelativeHandler extends PreSonus.ControlHandler
{
    constructor (name, cc)
    {
        super ();
        this.name = name;
        this.cc = cc;
    }

    receiveMidi (status, data1, data2)
    {
        if(status !== (PreSonus.Midi.kController | KLProtocol.kChannel) || data1 !== this.cc)
            return false;
        var delta = data2 - 64;
        if(delta !== 0)
            this.updateValue (delta > 0 ? 1 : -1);
        return true;
    }
}

// Drives one RGB button LED from a host value (play state, loop, click, ...).
class KLLedHandler extends PreSonus.ControlHandler
{
    constructor (name, buttonCC, onColor, offColor, invert)
    {
        super ();
        this.name = name;
        this.buttonCC = buttonCC;
        this.onColor = onColor;
        this.offColor = offColor;
        this.invert = invert;
    }

    sendValue (value, flags)
    {
        var on = klIsOn (value);
        if(this.invert)
            on = !on;
        if(this.device)
            this.device.setButtonLed (this.buttonCC, on ? this.onColor : this.offColor);
    }
}

// Receives text from the host (track name, parameter name/value) for the screen.
class KLTextHandler extends PreSonus.ControlHandler
{
    constructor (name, role, cc)
    {
        super ();
        this.name = name;
        this.role = role;
        this.cc = cc;
    }

    sendValue (value, flags)
    {
        if(this.device && this.device.display)
            this.device.display.setText (this.role, this.cc, klToText (value));
    }
}

// Receives an on/off state from the host (plug-in mode, selected track armed).
class KLStateHandler extends PreSonus.ControlHandler
{
    constructor (name, role)
    {
        super ();
        this.name = name;
        this.role = role;
    }

    sendValue (value, flags)
    {
        if(this.device && this.device.display)
            this.device.display.setState (this.role, klIsOn (value));
    }
}

//************************************************************************************************
// KLDisplay - keeps the screen state and renders it
//************************************************************************************************

class KLDisplay
{
    constructor (device)
    {
        this.device = device;
        this.pluginMode = false;
        this.armed = false;
        this.trackName = "";
        this.params = {};         // cc -> { name, value, linkName, linkValue }
        this.started = false;     // popups only after the first full render
    }

    param (cc)
    {
        if(!this.params[cc])
            this.params[cc] = { name: "", value: "", linkName: "", linkValue: "" };
        return this.params[cc];
    }

    isLinkable (cc)
    {
        return KLProtocol.kEncoderCC.indexOf (cc) >= 0 || KLProtocol.kFaderCC.indexOf (cc) >= 0;
    }

    setText (role, cc, text)
    {
        switch(role)
        {
        case "trackName":
            if(text === this.trackName)
                return;
            this.trackName = text;
            this.renderMain ();
            this.renderParam (KLProtocol.kEncoder9CC);
            this.renderParam (KLProtocol.kFader9CC);
            return;

        case "paramName":  this.param (cc).name = text; break;
        case "paramValue": this.param (cc).value = text; break;
        case "linkName":   this.param (cc).linkName = text; break;
        case "linkValue":  this.param (cc).linkValue = text; break;
        default: return;
        }
        this.renderParam (cc);
    }

    setState (role, on)
    {
        if(role === "pluginMode")
        {
            if(on === this.pluginMode)
                return;
            this.pluginMode = on;
            this.renderMain ();
            this.renderAllParams ();
            this.renderModeLed ();
            if(this.started)
                this.device.sendDisplay ("popup", KLProtocol.popup (on ? "Plug-in mode" : "Mixer mode",
                                                                   on ? "Control Link" : "Channels in bank"));
        }
        else if(role === "armed")
        {
            if(on === this.armed)
                return;
            this.armed = on;
            this.renderFooter ();
            this.device.setButtonLed (KLProtocol.kContextCC[1], on ? KLProtocol.kColor.RED : KLProtocol.kColor.RED_HALF);
        }
    }

    renderAll ()
    {
        this.renderMain ();
        this.renderAllParams ();
        this.renderModeLed ();
        this.device.setButtonLed (KLProtocol.kContextCC[1], this.armed ? KLProtocol.kColor.RED : KLProtocol.kColor.RED_HALF);
        this.started = true;
    }

    renderMain ()
    {
        if(!KLConfig.display)
            return;
        var track = this.trackName !== "" ? this.trackName : "No track selected";
        this.device.sendDisplay ("header", KLProtocol.header (KLConfig.headerText));
        this.device.sendDisplay ("main", KLProtocol.twoLines (this.pluginMode ? "Plug-in" : "Mixer", track));
        this.renderFooter ();
    }

    renderFooter ()
    {
        if(!KLConfig.display)
            return;
        var I = KLProtocol.kIcon, S = KLProtocol.kIconState;
        this.device.sendDisplay ("footer", KLProtocol.footer ([
            [I.MIXER, this.pluginMode ? S.CLOSED : S.OPENED],
            [I.ARM,   this.armed ? S.FRAMED : S.UNFRAMED],
            [I.LEFT,  S.UNFRAMED],
            [I.RIGHT, S.UNFRAMED]
        ]));
    }

    renderModeLed ()
    {
        this.device.setButtonLed (KLProtocol.kContextCC[0],
            this.pluginMode ? KLProtocol.kColor.OCEAN : KLProtocol.kColor.WHITE);
    }

    renderAllParams ()
    {
        var all = KLProtocol.kEncoderCC.concat (KLProtocol.kFaderCC, [KLProtocol.kEncoder9CC, KLProtocol.kFader9CC]);
        for(var i = 0; i < all.length; i++)
            this.renderParam (all[i]);
    }

    renderParam (cc)
    {
        if(!KLConfig.display)
            return;
        var p = this.param (cc);
        var name, value;

        if(cc === KLProtocol.kEncoder9CC || cc === KLProtocol.kFader9CC)
        {
            name = this.trackName;
            value = p.value;
        }
        else if(this.pluginMode && this.isLinkable (cc))
        {
            name = p.linkName;
            value = p.linkValue;
        }
        else
        {
            name = p.name;
            value = p.value;
        }

        if(name === "")
            this.device.sendDisplay ("param" + cc, KLProtocol.paramBlank (cc));
        else
            this.device.sendDisplay ("param" + cc, KLProtocol.paramDefine (cc, name, value));
    }
}

//************************************************************************************************
// KeyLabEssentialMk3Device
//************************************************************************************************

class KeyLabEssentialMk3Device extends PreSonus.ControlSurfaceDevice
{
    constructor ()
    {
        super ();
        this.debugLog = KLConfig.debug;
        this.handlers = {};
        this.encoderHandlers = [];
        this.display = new KLDisplay (this);
        this.ledCache = {};
        this.displayCache = {};
        this.isConnected = false;
    }

    onInit (hostDevice)
    {
        super.onInit (hostDevice);
        this.log ("KeyLab Essential mk3: init");
    }

    //--------------------------------------------------------------------------------------------
    // Handler factory - called by the host for each <Handler class="..."> in the surface file
    //--------------------------------------------------------------------------------------------

    createHandler (name, attributes)
    {
        var handler = null;
        var receives = false;
        var className = klAttr (attributes, "class", "");

        switch(className)
        {
        case "KLEncoderHandler":
            handler = new KLEncoderHandler (name, klAttrInt (attributes, "cc", -1), klAttrInt (attributes, "realign", 1) !== 0);
            this.encoderHandlers.push (handler);
            receives = true;
            break;

        case "KLRelativeHandler":
            handler = new KLRelativeHandler (name, klAttrInt (attributes, "cc", -1));
            receives = true;
            break;

        case "KLLedHandler":
            handler = new KLLedHandler (name,
                klAttrInt (attributes, "button", -1),
                this.colorByName (klAttr (attributes, "on", "WHITE")),
                this.colorByName (klAttr (attributes, "off", "WHITE_HALF")),
                klAttrInt (attributes, "invert", 0) !== 0);
            break;

        case "KLTextHandler":
            handler = new KLTextHandler (name, klAttr (attributes, "role", ""), klAttrInt (attributes, "cc", -1));
            break;

        case "KLStateHandler":
            handler = new KLStateHandler (name, klAttr (attributes, "role", ""));
            break;
        }

        if(!handler)
        {
            this.log ("KeyLab Essential mk3: unknown handler class " + className + " for " + name);
            return false;
        }

        this.handlers[name] = handler;
        if(receives)
            this.addReceiveHandler (handler);
        else
            this.addHandler (handler);
        return true;
    }

    colorByName (name)
    {
        var color = KLProtocol.kColor[String (name).toUpperCase ()];
        return color ? color : KLProtocol.kColor.WHITE_HALF;
    }

    //--------------------------------------------------------------------------------------------
    // Connection
    //--------------------------------------------------------------------------------------------

    onMidiOutConnected (state)
    {
        super.onMidiOutConnected (state);
        this.isConnected = state;
        if(state)
        {
            this.log ("KeyLab Essential mk3: MIDI out connected");
            this.sendBytes (KLProtocol.connection (true));
            this.sendBytes (KLProtocol.requestProgram ());
            this.resync ();
        }
    }

    // Repaint everything (after connecting, or when the user switches back to the DAW program)
    resync ()
    {
        this.ledCache = {};
        this.displayCache = {};
        for(var i = 0; i < this.encoderHandlers.length; i++)
            this.encoderHandlers[i].resetCache ();

        this.paintStaticLeds ();
        this.display.renderAll ();
        if(this.hostDevice)
            this.hostDevice.invalidateAll ();   // host re-sends every mapped value
    }

    paintStaticLeds ()
    {
        var C = KLProtocol.kColor, P = KLProtocol;
        // Defaults; host-driven LEDs (play, record, loop, click, mode, arm) get overwritten
        // as soon as the host sends their values.
        this.setButtonLed (P.kStopCC, C.WHITE_HALF);
        this.setButtonLed (P.kPlayCC, C.GREEN_HALF);
        this.setButtonLed (P.kRecordCC, C.RED_HALF);
        this.setButtonLed (P.kTapCC, C.WHITE_HALF);
        this.setButtonLed (P.kLoopCC, C.YELLOW_HALF);
        this.setButtonLed (P.kRewindCC, C.WHITE_HALF);
        this.setButtonLed (P.kForwardCC, C.WHITE_HALF);
        this.setButtonLed (P.kMetronomeCC, C.WHITE_HALF);
        this.setButtonLed (P.kSaveCC, C.WHITE_HALF);
        this.setButtonLed (P.kQuantizeCC, C.WHITE_HALF);
        this.setButtonLed (P.kUndoCC, C.WHITE_HALF);
        this.setButtonLed (P.kRedoCC, C.WHITE_HALF);
        this.setButtonLed (P.kContextCC[2], C.WHITE_HALF);
        this.setButtonLed (P.kContextCC[3], C.WHITE_HALF);
        this.setButtonLed (P.kPartCC, C.WHITE_HALF);

        if(KLConfig.padLeds)
            for(var i = 0; i < P.kPadNotes.length; i++)
                this.setPadLed (P.kPadNotes[i], false);
    }

    onExit ()
    {
        this.sendBytes (KLProtocol.connection (false));
        super.onExit ();
    }

    //--------------------------------------------------------------------------------------------
    // Incoming MIDI
    //--------------------------------------------------------------------------------------------

    onMidiEvent (status, data1, data2)
    {
        // Pad press feedback. Pads are only observed here (never consumed), so their notes
        // still reach your instrument track.
        var type = status & 0xF0;
        var channel = status & 0x0F;

        if(KLConfig.padFeedback && KLConfig.padLeds)
        {
            if((type === PreSonus.Midi.kNoteOn || type === PreSonus.Midi.kNoteOff)
               && KLProtocol.kPadChannels.indexOf (channel) >= 0
               && KLProtocol.kPadLedId[data1] !== undefined)
                this.setPadLed (data1, type === PreSonus.Midi.kNoteOn && data2 > 0);
        }

        // Momentary buttons without a host state: brighten while held. Observed only; the
        // surface mapping still receives the message.
        if(type === PreSonus.Midi.kController && channel === KLProtocol.kChannel
           && KLDevicePressFlash.indexOf (data1) >= 0)
            this.setButtonLed (data1, data2 > 0 ? KLProtocol.kColor.WHITE : KLProtocol.kColor.WHITE_HALF);

        return super.onMidiEvent (status, data1, data2);
    }

    onSysexEvent (data, length)
    {
        var program = KLProtocol.parseProgram (data, length);
        if(program < 0)
            return false;
        this.log ("KeyLab Essential mk3: program " + program);
        if(program === KLProtocol.kDawProgramByte)
            this.resync ();
        return true;
    }

    //--------------------------------------------------------------------------------------------
    // Output helpers
    //--------------------------------------------------------------------------------------------

    // Sends one SysEx message; bytes exclude F0/F7. Returns false when nothing was sent.
    sendBytes (bytes)
    {
        if(!this.isConnected || !this.hostDevice)
            return false;
        var buffer = this.sysexSendBuffer;
        if(!buffer)
            buffer = this.sysexSendBuffer = new PreSonus.SysexBuffer ();
        buffer.begin ([]);
        for(var i = 0; i < bytes.length; i++)
            buffer.push (bytes[i] & 0x7F);
        buffer.end ();
        this.sendSysex (buffer);
        return true;
    }

    // Display messages are de-duplicated per slot so unchanged text is not re-sent.
    sendDisplay (slot, bytes)
    {
        if(!KLConfig.display)
            return;
        var key = bytes.join (",");
        if(slot !== "popup" && this.displayCache[slot] === key)
            return;
        if(this.sendBytes (bytes) && slot !== "popup")
            this.displayCache[slot] = key;
    }

    setButtonLed (buttonCC, rgb)
    {
        if(!KLConfig.buttonLeds)
            return;
        var ledId = KLProtocol.kButtonLedId[buttonCC];
        if(ledId === undefined)
            return;
        var key = "b" + ledId;
        var value = rgb.join (",");
        if(this.ledCache[key] === value)
            return;
        if(this.sendBytes (KLProtocol.led (ledId, rgb, false)))
            this.ledCache[key] = value;
    }

    setPadLed (note, pressed)
    {
        var ledId = KLProtocol.kPadLedId[note];
        if(ledId === undefined)
            return;
        var bankA = note <= 43;
        var rgb = pressed ? KLProtocol.kColor.WHITE
                          : (bankA ? KLProtocol.kColor.OCEAN_HALF : KLProtocol.kColor.AMBER_HALF);
        var key = "p" + ledId;
        var value = rgb.join (",");
        if(this.ledCache[key] === value)
            return;
        if(this.sendBytes (KLProtocol.led (ledId, rgb, false)))
            this.ledCache[key] = value;
    }
}

// factory entry called by host
function createKeyLabEssentialMk3DeviceInstance ()
{
    return new KeyLabEssentialMk3Device ();
}
