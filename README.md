# Poof: webcam exit effects

A Chrome and Edge extension that lets you teleport, dissolve or blast off out of a video call.

![All 13 exits and 4 looks, shown on a test character](effects-preview.jpg)

- **13 exits:** Teleport, Dust, Portal, Glitch, Beam, Black Hole, Smoke, 8-Bit, TV Off, Bad Connection, Diwali Rocket, Marigold Petals, Rub Me Out
- **4 looks while you're visible:** Power Up, Ghost, Shadow Clones, Pencil Sketch
- **Extras:** come back in reverse, random effect, timer, auto-leave, clip recording, practice studio

## Install (about 1 minute)

1. Download `poof-extension.zip` from [Releases](https://github.com/kaz004/poof/releases/latest) and unzip it to a folder you will keep.
2. Open `chrome://extensions` (or `edge://extensions`).
3. Turn on **Developer mode**.
4. Click **Load unpacked** and choose the unzipped folder.
5. The practice studio opens. Click **Turn on camera**.

## Use it

1. Click **Save empty room**, step out of the picture and wait 5 seconds.
2. Sit back down, choose an effect and press **Vanish** (Alt + Shift + V).
3. Press **Come back** to reappear.

In a call, the Poof panel appears when your camera turns on. If the call was open before you installed Poof, reload the tab.

## Where it works

The browser versions of Google Meet, Zoom, Teams, Jitsi and Discord. It has been tested in Chrome with a mock meeting; if something breaks in a real call, please open an issue.

### Discord and other desktop apps

Desktop apps can't load extensions. Either use [discord.com/app](https://discord.com/app) in Chrome, or send the studio to the app with [OBS Studio](https://obsproject.com):

1. Open the Poof studio, turn off **Mirror my view** and press **Full screen**.
2. In OBS, add a **Window Capture** (or **Display Capture**) of it and press **Start Virtual Camera**.
3. In Discord, open **Settings > Voice & Video** and choose **OBS Virtual Camera**.
4. Keep the studio visible on screen, click it, and press Alt + Shift + V to vanish.

## Good to know

- Your mic stays on while you are hidden.
- Only you hear the sounds.
- Keep the camera still. If it moves or the light changes a lot, retake the room photo.
- Clothes that match your wall can leave holes in the effect.
- Video is processed on your computer and nothing is uploaded by Poof. The room photo is kept in the browser until you delete it.

## Tests

`test/` holds the browser tests: `make_cam.py` builds a fake webcam video, `meet.mjs` runs a mock meeting, `extra.mjs` covers the studio and auto-leave.

To run them (Windows, needs Node, Python with Pillow and NumPy, ffmpeg, openssl and Chrome), from `test/`:

    python make_cam.py
    openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days 30 -subj "/CN=meet.google.com"
    node meet.mjs
    node extra.mjs studio
    node extra.mjs leave
    node extra.mjs inphoto

Run `meet.mjs` on its own: it is timing-sensitive.

## Author

Made by [Kavyansh Singh](https://github.com/kaz004). Released under the [MIT License](LICENSE).
