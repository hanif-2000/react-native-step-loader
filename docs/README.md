# docs

`states.png` is the image at the top of the main README. It is a screenshot of `states.html`.

To regenerate it after editing `states.html` (macOS, Google Chrome installed):

```sh
cd docs
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=2 --window-size=1600,1640 --screenshot="$PWD/states.png" "file://$PWD/states.html"
```
