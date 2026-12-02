//************************************************************************************************
//
// Arturia KeyLab Essential mk3 - Fender Studio Pro 8 / Studio One integration
// Filename    : KeyLabEssentialMk3Component.js
// Description : Host-side component. Owns the Mixer / Plug-in mode switch; the rest of the
//               mapping lives in KeyLabEssentialMk3.surface.xml.
//
// Community project - not affiliated with or endorsed by Arturia or Fender.
//
//************************************************************************************************

include_file("resource://com.presonus.musicdevices/sdk/controlsurfacecomponent.js");

class KeyLabEssentialMk3Component extends PreSonus.ControlSurfaceComponent
{
    onInit (hostComponent)
    {
        super.onInit (hostComponent);

        // 0 = Mixer mode (knobs = pan, faders = volume of the 8 channels in the bank)
        // 1 = Plug-in mode (knobs/faders only drive what you assigned with Control Link)
        this.pluginMode = hostComponent.paramList.addInteger (0, 1, "pluginMode");
    }

    // Context button 1 (under the screen). Called on press and on release; act on press only.
    onModeButton (value)
    {
        if(!value)
            return;
        this.pluginMode.setValue (this.pluginMode.value ? 0 : 1, true);
    }

    paramChanged (param)
    {
    }
}

// factory entry called by host
function createKeyLabEssentialMk3ComponentInstance ()
{
    return new KeyLabEssentialMk3Component ();
}
