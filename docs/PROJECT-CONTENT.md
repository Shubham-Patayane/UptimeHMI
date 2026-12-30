# Plant projects made with UptimeHMI

The public UptimeHMI programs — station, designer, operator panel, and any later change to those programs — are offered under the GNU Affero General Public License. See [LICENSE](../LICENSE) and [LICENSE-NOTES.md](LICENSE-NOTES.md).

A plant project is a separate work. It is the material an engineer builds so a site can run: screens, connections, and the settings that belong to that site. That material is the author's, not a modified copy of UptimeHMI.

## What belongs to the author

When the items below were made for a machine, a plant, or a customer, and they do not copy UptimeHMI's own program text, treat them as the author's work:

- the project document, including pages, layers, templates, reusable components, widgets, and layout settings
- theme colours, fonts chosen for that project, and screen translations
- tag bindings, expressions, value maps, and display rules
- OPC UA endpoints and mappings, and any Modbus host, unit, and register map
- sequence programs, presets, alarm rules, reports, calculated tags, and event scripts
- notification settings, account lists, and other site configuration kept with the station
- pictures, camera addresses, and SVG drawings placed on a screen
- widget folders and scripts installed for a project, including scripts that use the documented `uptime_hmi` object

Samples, alarm records, and activity entries written while the plant runs are the plant's records as well.

## How that work may be used

The author may keep a plant project private, license it on any terms, and ship it with a machine or a paid job. Showing those screens to operators does not, by itself, place the project files under the AGPL. It also does not create an AGPL duty to publish the project.

A site widget that only talks to UptimeHMI through a documented interface stays the site author's work. Calling that interface does not make the widget a modified copy of the UptimeHMI programs.

## What this page does not grant

This page gives no extra rights in UptimeHMI itself. A change to the station, the designer, the panel, or any other part of the public tree stays under the AGPL. Passing that changed program to someone else, or letting people use a changed copy over a network, still brings the AGPL source duties.

If those duties do not fit the job, the owner may offer a commercial license. See [COMMERCIAL-LICENSE.md](COMMERCIAL-LICENSE.md).

This page sits beside [LICENSE](../LICENSE). It does not rewrite the Affero GPL. If this page and the Affero GPL ever appear to conflict about the public-tree grant, the Affero GPL controls that grant.
