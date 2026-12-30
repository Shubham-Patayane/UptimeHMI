# Custom graphics

When the built-in widgets are not enough, you can bring your own graphics: images, network cameras, SVG drawings with live bindings, and sandboxed JavaScript plugin widgets. This page explains each option, its limits and the security rules that apply.

All four are added in the [Screen designer](screen-designer.md) with **Add widget…** and configured in the inspector.

## Contents

- [Images](#images)
- [Camera](#camera)
- [SVG drawings](#svg-drawings)
- [Project SDK widgets](#project-sdk-widgets)
- [Custom plugin widgets](#custom-plugin-widgets)
- [Related](#related)

## Images

The **Image** widget shows a static picture, such as a logo or a photo of the machine.

- **Upload** a PNG, JPEG, SVG or WebP file under 150 KB. The image is stored inside the project, so it travels with exports.
- Or enter a **URL**: an `http://` or `https://` address, or a path on the station starting with `/`. URLs are limited to 2048 characters.

## Camera

The **Camera** widget shows a network camera.

1. Enter the **Camera URL**, for example an MJPEG stream such as `http://camera.local/mjpeg` or a snapshot such as `/snapshot.jpg`.
2. Choose **Fit**: `contain`, `cover` or `fill`.
3. Choose **Refresh**:
   - **Live stream (MJPEG)** keeps one connection open.
   - **Snapshot every** 0.5, 1, 2, 5, 10, 30 or 60 s reloads a still image.

If the camera does not answer, the widget shows **Camera offline**. Snapshot cameras retry on the next refresh (**Camera offline · retrying**). Live streams wait for an operator to select **Retry**.

> **Note**
> The panel loads the camera image directly from the operator's browser, not through the station. The camera must be reachable from every panel PC. When panels use HTTPS, browsers treat `http://` camera images as mixed content and may block them; use a camera that serves HTTPS. See [Troubleshooting](troubleshooting.md#camera-shows-camera-offline-on-an-https-panel).

## SVG drawings

The **SVG drawing** widget renders your own vector drawing and animates parts of it from live tags. Use it for custom symbols, machine outlines or anything a P&ID symbol does not cover.

### Add a drawing

1. Add an **SVG drawing** widget and select it.
2. Select **Upload SVG** and choose a file under 200 KB, or paste the markup into **SVG markup**.
3. Choose **Fit**: `contain` (keep proportions, fit inside), `cover` (keep proportions, fill and crop) or `fill` (stretch).

To bind a part of the drawing, give that element an `id` in your drawing tool. The inspector lists every usable ID under **Element ids**. IDs start with a letter or underscore and have up to 64 characters.

### Bind elements to tags

Select **Add binding** (up to 32 per drawing) and set:

| Field | Meaning |
| --- | --- |
| **Element** | **Whole drawing** or one element ID |
| **Property** | What changes, see the table below |
| **Tag** | The tag that drives it |
| **On color**, **Off color** | For fill and stroke |
| **Min**, **Max** | The value range the property spans |

| Property | Behaviour |
| --- | --- |
| **Fill color**, **Stroke color** | An on/off tag picks the on or off colour. A number blends from the off colour at **Min** to the on colour at **Max**. |
| **Opacity** | Transparent at **Min**, opaque at **Max**. Off is transparent. |
| **Rotate** | Turns the element about its centre between **Min** and **Max** degrees. Off is **Min**. |
| **Visible** | Shown while an on/off tag is on, or while a number lies within **Min**–**Max**. |
| **Text** | Replaces the element's text with the live value and unit, or **On**/**Off**. |

While a tag has no valid value, the element stays as drawn.

### What is removed

Drawings are rebuilt from an allowlist of SVG elements when you save, on both the panel and the station:

- `script`, `foreignObject`, `iframe`, `object`, `embed`, `noscript`, `template` and `metadata` are removed together with their content.
- Unknown elements lose their tags, but their text stays.
- Event handler attributes (`onclick` and similar), `javascript:` and `vbscript:` URLs are removed.
- `data:` URLs are kept only for PNG, JPEG, GIF and WebP images.
- `@import` is removed from `<style>` blocks. Styles stay inside the widget and cannot affect the rest of the screen.

The inspector reminds you: **Scripts, event handlers and external pages are removed when saved.** See [Security](../reference/security.md#svg-sanitisation) for details.

> **Two ways to add a widget.** Installing a folder, below, needs no rebuild and runs sandboxed. Developers can also [write a React widget](../frontend/WIDGETS.md) that is built into the app.

## Project SDK widgets

A project SDK widget is a folder with `manifest.json` and one script. The script may be JavaScript, TypeScript or TSX. The station compiles TypeScript when the folder is installed, and again if a copied folder has a newer source than `compiled.js`. Compile errors are shown and the widget is not installed. JavaScript widgets stay as they are and do not need Node. After install, the widget appears in **Add widget** under its own title. Saved layouts store the plugin id as `kind`. Older layouts with `kind: "custom"` still load. The inspector is built from the manifest fields: declared values, bindable field bindings, and the tag rule. It does not ask you to pick a plugin again or to add free-form props. The compiled script still runs in the same sandboxed frame as a custom plugin, and writes still go through the guarded write path. The operator page never loads the project script.

### Add a Fill meter

1. Create a folder `fill-meter` with the files below, or copy `examples/widgets/fill-meter`.
2. In the designer, open **Add widget…**, choose **Install widget folder**, and select `manifest.json` and `widget.js`.
3. Place **Fill meter** from the Custom group. Bind a numeric tag, set **Caption**, and choose **Tone**. Caption can follow a tag, expression or role.

`manifest.json`:

```json
{
  "id": "fill-meter",
  "title": "Fill meter",
  "description": "Shows a tank fill as a labelled bar",
  "size": [220, 88],
  "bind": "number",
  "entry": "widget.js",
  "fields": [
    { "key": "caption", "title": "Caption", "hold": "text", "fallback": "Fill", "bindable": true },
    { "key": "tone", "title": "Tone", "hold": "choice", "fallback": "ok", "choices": ["ok", "warn", "alarm"] }
  ],
  "tags": ["level"]
}
```

| Field | Rules |
| --- | --- |
| `id` | Required. Must equal the folder name. |
| `title` | Required. Palette title and default label. |
| `size` | Optional `[width, height]`. `defaultSize` is still accepted. |
| `bind` | Optional tag rule: `none`, `number`, `boolean`, `writable`, `any` or `optional`. Default `optional`. |
| `fields` | Inspector fields. Each has `key`, `title`, `hold` (`text`, `number`, `flag` or `choice`), `fallback`, and optional `bindable`, `choices`, `min` and `max`. Legacy `props` still work. |
| `entry` | Script file in the folder. Default `widget.js`. |
| `tags` | Tag IDs the script reads. |

The station validates the manifest, rejects path traversal and oversized files, and lists each valid widget on `GET /api/custom-widgets`.

## Custom plugin widgets

A plugin widget is a small JavaScript program you install on the station. It runs in a sandboxed frame, receives live values and can ask the panel to write tags. Use it for visualisations the built-in widgets cannot draw. SDK widgets use this same sandbox.

### Install a plugin

Plugins live in a `widgets` folder beside the project's database:

| Server | Plugin folder |
| --- | --- |
| Projects server | `data/projects/<project-id>/widgets/<plugin-id>/` |
| Standalone station | `data/widgets/<plugin-id>/` |

Each plugin folder holds a `manifest.json` and one script file (`.js`, `.ts` or `.tsx`). The station reads the folder on request, so no restart is needed: in the designer, select **Reload plugin list** next to **Plugin**. TypeScript is compiled to JavaScript before the sandboxed frame runs it. Source stations with Node.js can compile `.ts` and `.tsx`. Packaged stations and Docker accept `.js` and reject `.ts` or `.tsx` with a clear error.

### Manifest

```json
{
  "id": "level-bar",
  "title": "Level bar",
  "description": "Vertical bar with a target marker",
  "entry": "widget.js",
  "defaultSize": [160, 300],
  "props": [
    { "key": "target", "label": "Target", "type": "number", "default": 80 },
    { "key": "caption", "label": "Caption", "type": "string", "default": "Level" }
  ],
  "tags": ["level", "target"]
}
```

| Field | Rules |
| --- | --- |
| `id` | Required. Must equal the folder name: lowercase letters, digits, `_` and `-`, starting with a letter or digit, up to 64 characters. |
| `title` | Required, up to 48 characters. Shown in the **Plugin** list and used as the default label. |
| `description` | Optional, up to 200 characters. Shown under the plugin picker. |
| `entry` | Optional script file name ending in `.js`, `.ts` or `.tsx`. Default `widget.js`. Must be inside the plugin folder. TypeScript needs Node.js on the station. Packaged stations and Docker accept `.js` only. |
| `defaultSize` | Optional `[width, height]` in pixels. Default `[320, 220]`. |
| `props` | Optional, up to 32 entries. Each has a unique `key` (a letter followed by letters, digits or `_`), a `label`, a `type` of `string`, `number` or `boolean`, and a `default` of that type. String defaults are limited to 500 characters. |
| `tags` | Optional, up to 64 tag IDs the plugin reads. List every tag the plugin uses. The panel then asks the station only for the tags that page needs, including this list and the widget's bound tag. If `tags` is omitted, the page still stays scoped: UptimeHMI infers tags from the widget's bound tag and from string props that look like tag IDs. The plugin itself still receives a 1 Hz snapshot of project values so existing plugins keep working. Prefer declaring `tags` so the plugin sees live scoped values instead of that snapshot. |

The manifest may be up to 64 KB and the script up to 512 KB. A folder with an invalid manifest is skipped and logged by the station.

### Configure the widget

1. Prefer placing an installed SDK widget from **Add widget**. For a legacy plugin, add a **Custom plugin** widget and choose the **Plugin**. The widget takes the plugin's title and default size.
2. Optionally pick a **Tag**. The plugin receives that tag's metadata and value.
3. Set the props declared in the manifest. A legacy plugin can still use **Add prop** for an extra, free-form prop.

### Script API

The script runs in a page with an empty `<div id="root">`. A global `uptime_hmi` object connects it to the panel:

| Member | Description |
| --- | --- |
| `uptime_hmi.state` | The latest state, or `null` before the first update. |
| `uptime_hmi.onUpdate(listener)` | Calls `listener(state)` on every update, and immediately if a state exists. Returns a function that removes the listener. |
| `uptime_hmi.write(tag, value)` | Asks the panel to write a tag. Returns a request number. |

The state object has these fields:

| Field | Content |
| --- | --- |
| `label` | The widget's label |
| `props` | The widget's prop values |
| `tag` | The bound tag's `id`, `label`, `unit`, `type`, `min`, `max` and `writable`, or `null` |
| `value` | The bound tag's value, or `null` |
| `values` | Tag values by tag ID. With a declared `tags` list this is the page's scoped feed; a plugin that omitted `tags` also receives a 1 Hz snapshot of the other project values. |
| `theme` | Theme colours, also set as CSS variables `--text`, `--muted`, `--panel`, `--bg`, `--line`, `--accent`, `--green` and `--red` |

After a write request, the panel posts a message `{ type: 'uptime_hmi:written', id, ok, error }` to the frame. A request for a tag that is not writable, or with a value of the wrong type, is ignored.

A minimal `widget.js`:

```javascript
const root = document.getElementById('root')
uptime_hmi.onUpdate(state => {
  const value = state.value ?? '—'
  root.textContent = `${state.props.caption}: ${value} ${state.tag?.unit ?? ''}`
  root.style.color = 'var(--accent)'
})
```

### Sandbox rules

- The frame has an opaque origin and runs only its own inline script. It cannot load anything from the network; images and fonts must be `data:` URLs.
- A plugin that lists `tags` reads those tags from the page feed. A plugin that omits `tags` can still read other project values from the 1 Hz snapshot.
- Writes go through the panel's normal write path with the signed-in user's permissions, the PLC write checks and the activity log. While a client PC locks PLC writes, plugin writes to PLC tags are refused too.

See [Security](../reference/security.md#custom-widget-sandboxing) for the full policy.

## Related

- [Screen designer](screen-designer.md)
- [Operating the HMI](operating.md#plc-writes-and-locks)
- [Security reference](../reference/security.md)
- [Project schema reference](../reference/project-schema.md)
