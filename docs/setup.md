# Setting up a new dashboard

This guide takes a new installation from nothing to a working dashboard: a picture of your home with live lights, floor plans you can tap into, heating and energy. Everything is done in the Home Assistant UI; no files need editing.

Plan for about an hour, most of it spent on the pictures. Buttons are named as they read in English; the dashboard's own buttons follow the language you pick for it.

## What you need

- Home Assistant 2025.6 or newer, with an administrator account.
- Home Assistant's **Marketplace** (2026.11 and newer; [HACS](https://hacs.xyz) before that), or SSH or Samba access to copy files.
- **An overview picture** of the property from above. A drone photo taken at an angle works best; without a drone, [make one from a 3D map](overview-picture.md). Any size is fine; about 1200 to 2500 pixels wide keeps it sharp without being slow.
- **A floor plan picture** per building or storey: a scanned drawing, an estate agent's plan or a realistic render seen from above, cropped to the outer walls.
- Optional: an **evening picture**, the same view at dusk with every light off.

## 1. Install the integration

**From the Marketplace** (Home Assistant 2026.11 and newer)

1. **Settings → Marketplace**, search for **PlanView Dash** and install it. The first time, the Marketplace shows a notice that community code is not reviewed by Home Assistant.
2. Setup starts right away: continue with step 2 below.

Not found by the search yet? **Settings → Marketplace → Add from link**, paste `https://github.com/rsundin/planview-dash` and install **PlanView Dash** (it asks you to sign in with GitHub once).

New versions are offered like updates of any other integration; see [Upgrading](#upgrading).

*Before Home Assistant 2026.11:* open HACS, search for **PlanView Dash**, download it and restart Home Assistant. If the search does not find it yet: HACS → three-dot menu → *Custom repositories* → add the repository URL with category **Integration** → download **PlanView Dash** → restart Home Assistant.

**Manually**

Copy `custom_components/planview_dash` from this repository to `<config>/custom_components/planview_dash`, then restart Home Assistant. From a computer with SSH access you can use `scripts/deploy.sh user@host`.

## 2. Add a dashboard

1. **Settings → Devices & services → Add integration → PlanView Dash.**
2. Give it a **Name** (shown in the sidebar; renaming it later in the setup guide or under the integration's **Configure** renames the sidebar entry too), choose the **Type of home** (house or apartment), a **Sidebar icon** and optionally an **Address**. Without one, the address is made from the name; if Home Assistant already uses it for a page of its own (as with *Home*), `-dash` is added. **Only for administrators** hides it from the sidebar of other users.
3. The dashboard appears in the sidebar. Add the integration again for another home.

Each dashboard has its own folder, `<config>/planview_dash/sites/<name>/`, holding its config and pictures. These files are only served to logged-in users. Removing the integration entry removes the panel but keeps the folder.

A new dashboard starts from an example, with no lights or sensors linked since those are your own:

- **House:** a day and evening picture of a house and a garage, with floor plans, rooms, windows and solar panels already drawn.
- **Apartment:** a floor plan only, with rooms and a balcony. The dashboard opens on the floor plan; an overview picture can be added later in the setup guide, and a house's overview picture can be removed there too.

Keep the example to try the dashboard out, place your own lights in it, or replace the pictures with your own home. If your Home Assistant has areas, the quickest start is **Start from my Home Assistant** in the setup guide (below): a working floor plan with nothing to draw.

## 3. Run the setup guide

Open the dashboard. On the first visit the setup guide opens by itself; later it is under **Setup** in the header (administrators only). Work through the steps on the left, then **Save**. **Undo** and **Redo** at the top (or Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z) step through everything changed since the guide opened, until you save.

### Basics

The dashboard's name, the language on screen and the currency for prices. Swedish and English are written by hand; Danish, German, Finnish, Norwegian (bokmål) and Dutch are machine-assisted and marked so in the list (corrections are welcome, see [translating.md](translating.md)). Numbers and times follow the language, for example `2,7 kW` in German. A new dashboard starts in Home Assistant's language when the dashboard has it, otherwise in English.

**Start from my Home Assistant** is offered here, and under **Floor plans**, until the dashboard has floor plans of its own. It makes a floor plan for each floor in Home Assistant, with a tile for each area on that floor, linked to the area; a room with more devices gets a wider tile. Areas on no floor share a plan named *Other rooms* (or *Home* when Home Assistant has no floors). Lights, thermostats and temperature sensors show up in their tiles by themselves, and the area's sensors work as in a drawn room. The example pictures are replaced. **Save**, and the dashboard opens on the first floor.

Later, a tile plan can get a real picture under **Floor plans**: **Upload a picture of the plan** stretches the tiles over it, and each room gets a button to draw it where it really is. Its area link and the lights you have placed stay.

### Overview picture

Optional for an apartment: without it the dashboard opens on the floor plan. **Remove overview picture** turns a house into floor plans only.

1. **Upload** the day picture. Replacing the example picture also clears the example's buildings, windows and solar panels, since they were drawn on that picture.
2. Optionally upload the evening picture. It must have exactly the same size as the day picture; the guide refuses one that does not match.
3. **Draw a building** for every building: click its corners in order, pick its Home Assistant area in the bar, then **Done**. Pick the floor plan it opens once you have added one, here or under **Floor plans**. A building without a floor plan, such as a shed or a workshop, opens the lights, heating and sensors of its area when tapped.
4. **Draw a panel area** for every group of solar panels, and set the peak output in kW. The panels glow green while producing, stronger as output approaches the peak.
5. **Draw a window** and pick the room behind it, to have it light up when a light in that room is on. Needs a floor plan with rooms first.

**Draw on the picture → Open the picture** does all of it in one place, without a window to open and close for each thing. Pick a tool (building, solar panel, window, lamp, energy) and drag a rectangle, or tap for a lamp or an energy point. Then drag the corners into place: a window seen at an angle is not a rectangle. **Another like this** puts a copy beside the one you just drew, with the same room. **+** zooms in, and **Show the evening** shows the picture as it will look with every lamp on. **Cancel** leaves everything as it was.

**A picture with the lights on** (optional) saves most of the drawing. Make it from the evening picture with the *lights-on prompt* in the guide, in the same size, and upload it as **Lights-on picture**. Then:

- **Find windows and lamps** compares the two and goes through what it found one at a time: pick the room or the light and press **Add**, or **Skip**. Reflections and light on the ground can be suggested too; skip those. It happens in your browser, nothing is sent anywhere.
- In the evening the light on the dashboard is the picture's own: where a lamp is on, the lit picture shows through. Coloured lamps are still drawn, and so is all light in light mode.

### Floor plans

1. **Upload floor plan picture.** One per building or storey.
2. **Draw a room** for every room: click the corners, pick its Home Assistant area in the bar, **Done**.
   **Draw the rooms on the picture** is faster: tap inside a room and its walls are found, or drag a rectangle over it. Corners snap to the walls in the picture and to the other rooms. An open plan, where no walls close around the spot, has to be dragged.
3. **Pick the room's Home Assistant area.** The room takes the area's name and its lights, thermostat and temperature sensor. The lights are set out in the middle of the room; move them to their real spots in placement mode. Rooms already named like an area can be linked all at once with **Link rooms and floors with the same name**. Without areas, type the room's name instead and place everything by hand.
4. **Pick the building on the overview picture** that opens the plan. Tapping that building lifts its roof and shows the plan. The same link can be set under **Overview picture**, where each building says which plan it opens. With a single building and a single plan they are linked by themselves.

**From the quick start:** upload a picture and open **Draw the rooms on the picture**. The rooms lie on it as tiles: drag each one to where it is and its corners to the walls, or into the right room and press **Follow the walls**. Lamps come along.

**No drawing at all?** **Draw a floor plan** gives you a grid where one square is a metre: drag a rectangle for each room, and the next one from its corner. The size is shown as you drag. The plan works as it is. To get a picture, press **Save as a picture**, give it to an image model with the prompt beside the button, and upload the result; the rooms stay where they are.

**Sunlight:** with the **Window** tool, drag along the wall where each window is, and set **North** (degrees clockwise from the top of the picture: 0 is up, 90 is right). When the sun shines, patches of light move over the floor through the day.

**Edit shape** next to a room (and next to a building under **Overview picture**) opens it on the picture to adjust:
- drag a corner to move it; drag the small dot in the middle of an edge to add a corner there; press and hold a corner, or right-click it, to remove it (a shape keeps at least three);
- drag inside the shape to move all of it. A room takes its lamps and its name label along;
- click a corner or the shape, then nudge it with the arrow keys, ten times as far with Shift;
- **Snap to other shapes** (on by default, remembered on the screen) puts a corner on a nearby corner or edge of the other rooms, so walls line up. It works when drawing a new room too;
- **Undo** and **Redo** work inside the editor; **Cancel** leaves the shape as it was.

Rooms do not need to be exact. A room is used to find which room you tap in, to tint it by temperature and to light up windows.

A room linked to an area also shows the area's door, window, lock, presence and alarm sensors on its own: an icon on the floor plan when a door or window is open, a faint outline while someone is there, and a warning above the picture when a smoke or leak sensor goes off or a window is open while the room is heating. Each floor plan can be linked to a Home Assistant floor too; the plans are then named after the floors and listed in floor order.

### Energy and weather

Pick the sensors you have; leave the rest empty and their rows or cards are hidden.

| Row | Typical sensor |
| --- | --- |
| House usage, From the grid, Solar, Battery, Car charger | power sensors in W or kW |
| Battery level | battery state of charge in % |
| Used today, Solar today | energy sensors in kWh that reset daily |
| Cost today, Battery savings today | sensors in your currency |
| Electricity price today | a price sensor with prices per hour or per quarter-hour, such as Nord Pool (the HACS integration, or Home Assistant's own) |
| Weather | any `weather.*` entity |

**Heating devices** lists thermostats that are not linked to a room yet, such as a heat pump. Ticked ones are shown in the heating card.

### Buttons

Tick the scenes and scripts to show as buttons, and give them short names.

**All on and all off** turns the **All on** and **All off** buttons on or off. They sit behind the lamp in the header (also on a wall screen in kiosk mode) and at the bottom of the lights card. Untick lights that the buttons should leave alone, such as garden lights on a schedule.

**Goodnight** shows a button that leaves the lights on for a few minutes while you go to bed, then turns the same lights off. Set the minutes, and pick a script of your own to run when the lights go off (to lock up or turn the TV off) if you like. From 1.1 it can also pause the music and turn off the TVs when the lights go off.

### Wall screen

All optional, for tablets and screens on the wall (see [configuration.md](configuration.md#wall-screens) for the details):

- **Doorbell**: the doorbell entity (a binary sensor, or an event or button entity) and its camera. When it rings, the dashboard shows the camera in a window that closes by itself.
- **Idle mode**: how long without touch before a screen in kiosk mode goes back to the start, night hours when it dims, and the motion sensors that wake it.
- **The house as screensaver** (1.1): after a while without touch, the overview fills the screen with a big clock, the outdoor temperature, the next event from a calendar you pick, warnings and what is playing. A touch goes back; at night the dimmed screen takes over.
- **Light mode** for every screen; for one screen only, add `?lite` to its address.

### Screens

New in 1.1. Profiles for each wall screen or tablet: a name, where it starts (the overview, a floor plan or a room), and **Guest mode**, which hides placement, setup and cameras, keeps locks, alarms and garage doors read-only, and can hide chosen rooms. A device picks its profile under the **Kiosk mode** button, or with `?screen=<id>` on its address. See [configuration.md](configuration.md#screen-profiles-and-guest-mode).

### Closed house

New in 1.1, for a summer house. Say what tells the dashboard the house is closed (a helper switch, or that nobody is home), the frost and damp limits, and optionally a date and time helper for warming up before you arrive; the step shows an example automation to copy into Home Assistant. See [configuration.md](configuration.md#the-closed-house).

### Lights and heating

Opens placement mode (also available as **Place** in the header):

1. Pick a light, switch, thermostat or temperature sensor in the list. Unplaced ones are listed first, with their Home Assistant area; the search also finds entities by area.
2. Tap where it is. On a floor plan the room is found from the tap: a light is placed at that spot, a thermostat or sensor is linked to the room. On the overview picture a light becomes an outdoor lamp; tap again to add more fixtures switched by the same entity. Outdoor lamps in the same Home Assistant area share one switch in the lights card.
3. To move something already placed, drag the lamp to its new spot; on a floor plan it can go into another room. On the overview picture each fixture of an outdoor lamp moves on its own. Tap a lamp to see which one it is: a tag over it shows its name and entity id, and it is selected in the list.
4. Fine-tune a selected lamp with the arrow keys (Shift moves ten times as far); it is saved when you stop pressing.
5. **LED strips** are drawn as what they are. Select a placed light and pick **Line** or **Surface** under **Drawn as**. A line starts across the lamp's spot: drag its ends to where the strip starts and stops, and drag the small dot on the line to add a bend, for example around the corner of a worktop. A surface starts as a small rectangle: drag its corners over a ceiling cove or a backlit panel. **Done** puts it on the picture, where it glows along its whole length in the light's own colour. **Width** sets how wide a line is drawn. Drag a strip to move all of it, pick **Line** or **Surface** again to change its shape, and **Spot** makes it a round lamp again. Outdoor lamps on the overview picture can be drawn the same way.
6. **Cameras** have a group of their own. Tap where a camera sits, anywhere on a floor plan or the overview picture. Once placed, **↺** and **↻** turn its field of view in steps of 45°, and **Motion sensor** picks the sensor that turns it red. A tap on a camera in the dashboard opens it.
7. **Undo** and **Redo** (or Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z) step back through the changes in placement mode until you save or throw the draft away.
8. **Save to Home Assistant.**

New outdoor lamps are drawn as wall lamps. To make one a flood or deck light, change its `type` to `ground` in `site.json` (see [configuration.md](configuration.md)).

### Backup

The last step, for administrators in the Home Assistant panel:

- **Export**: **Download .zip** saves the dashboard as one file: `site.json` and every picture in its folder. Entity ids are in it, so keep it to yourself.
- **Import**: **Choose .zip …** reads a file exported from PlanView Dash into this dashboard, after you confirm. It replaces the settings and adds the pictures; pictures already there with other names stay. To move a dashboard to another Home Assistant, or copy it, add a new dashboard there (step 2) and import into it. Home Assistant checks the whole file first and imports nothing if any part fails: only `site.json` and jpg, png or webp pictures (checked by content), at most 100 MB unpacked, 25 MB per picture and 200 files, and no names that lead out of the dashboard's folder.
- **Restore points**: every save keeps the version it replaced, up to the last 10 (`site.json.1` is the newest, up to `site.json.10`). Each is listed with when it was saved and how many floor plans and rooms it has; **Restore** makes it the current one, after you confirm. An import or a restore keeps the settings it replaced as a restore point too, so it can be undone the same way. Pictures are not part of a restore point.
- **Two people editing**: if someone else, or another tab, has saved the dashboard since you opened the setup guide or placement mode, saving asks first. **Save anyway** replaces their version, which stays as a restore point; **Cancel** saves nothing and keeps your changes on screen.

## Speakers and TVs

New in 1.1, with nothing to set up: speakers and TVs in a room's Home Assistant area show up on the floor plan by themselves. Hold a room to open it and control them under **Now playing**, or tap **Music** on the floor plan to play music in more rooms at once, move it from room to room and set the volume per room. While something plays, the header says what and where. See [configuration.md](configuration.md#speakers-and-tvs).

## The card

The picture also works as a card in any other Home Assistant dashboard: the overview, one floor plan or one room. The card comes with the integration, so there is nothing more to install. After an update that adds or changes it, reload the browser page once.

1. Open a dashboard, choose **Edit dashboard**, then **Add card**, and search for **PlanView Dash**.
2. Pick the **Dashboard** (every PlanView Dash dashboard you have added is listed) and what to **Show**: the overview, a floor plan or a room.
3. In a sections view, drag the card's corner to size it. In other views, set **Height** in pixels (400 if left empty).

The same in YAML:

```yaml
type: custom:planview-dash-card
site: my-home          # the dashboard's folder name, as in step 2
view: room:kitchen     # overview (default), plan:<floor plan id>, room:<room id> or music
height: 400            # optional; not needed in a sections view
```

Good to know:

- The card shows only the picture: no header, energy cards, warnings or setup. Tapping a building opens its floor plan, tapping a room opens the room's panel inside the card, and lamps and heating work as in the dashboard.
- A card for a floor plan or a room stays on that floor plan. A card for `music` (1.1) opens the first floor plan with speakers, in the music view. A card for the overview of a dashboard without an overview picture starts on its first floor plan.
- From Home Assistant 2026.6, picking a lamp or a thermostat in **Add card** suggests the room it is in, if the lamp is placed in a room or the room is linked to the lamp's area.
- Night mode, pinch zoom and light mode for older tablets work as in the dashboard. Kiosk mode, idle mode and the doorbell camera belong to the dashboard itself and are not part of the card.
- Everyone who can see the dashboard you put the card in sees the picture, also when the PlanView Dash dashboard itself is set to administrators only: that setting hides it from the sidebar, and the card is your choice to show it. Changing the setup stays with administrators, in the dashboard.

## Tips for the pictures

**Overview from a drone photo.** Fly high enough to have the whole property in view, camera tilted down about 45°. Daylight with soft shadows works best.

**No drone?** Make the day and evening pictures from a 3D map and an AI image model: see [An overview picture without a drone](overview-picture.md). The setup guide has the same steps and prompts under **Overview picture**.

**Evening picture with an image model.** Give the day picture to an image model with a prompt like:

```
Edit this exact image. Keep the camera angle, framing, image size and every building,
tree and rock exactly where they are. Change the time of day to blue hour shortly after
sunset: deep blue sky glow, cool ambient light, soft shadows. All lights are OFF: no
outdoor lamps, no lit windows. Photorealistic. No people, no text.
```

Check that the result has the same pixel size; resize it if needed. Lamps lit in the picture would stay lit when switched off, so they must be off.

**Realistic floor plan.** A plain drawing works. For a more lifelike look, give the drawing to an image model:

```
Photorealistic top-down architectural render of this exact floor plan, seen straight from
above with the roof removed. Match the walls, rooms and doors exactly. Furniture placed
sensibly in each room. Soft light. Crop exactly to the outer walls. No text or labels.
```

## What the colours and the light mean

- **Light fills its room.** A room with a lamp on shows its part of the floor plan at full strength, up to its walls, and dark rooms stay dimmed. The arc round a lamp is its brightness. By day, lit lamps on the overview have a ring and lit windows an outline.
- **Warm and cold.** A room is blue when it is colder than its thermostat asks for and orange to red when it is warmer, stronger the further off; at the right temperature it has no colour. A room without a thermostat is compared with the comfortable range. A room being heated right now glows softly.
- **Temp, Humidity, CO₂ and Power** in the picture's corner change what the colours show. They appear when rooms have such sensors in their Home Assistant area. Power adds up the power sensors in the room, and the energy card lists what uses the most right now.
- **On the overview** each building has its average temperature at its top, with a flame while it is heating, and the number of lamps on when no windows are drawn on it. **Heat** colours the buildings like the rooms.
- **Energy.** The ring round the house grows with what it uses, in the colours of where the power comes from. The battery's label shows how full it is. Lines from the grid take the colour of the electricity price now.

## Replay the day

**Replay the day** in the picture's corner shows the last 24 hours again: lamps, doors, heating, the energy flow and the sun. Drag the slider or let it play. Nothing can be switched while the past is shown; **Back to now** ends it, and so does an alarm. It reads Home Assistant's own history, so an entity left out of the recorder stays as it is now. Music is not replayed, and guest screens and cards do not have the button.

## Evening

After sunset (or with the header button set to night) the pictures are dimmed, the evening picture replaces the day picture if there is one, and lamp light on the overview and on the floor plans stands out.

## Text size and accessibility

**Text size.** The **Aa** button in the header steps between normal, large (15 % larger) and extra large (30 % larger). It scales the header, the cards, the room panel, warnings and buttons together, touch targets included, and the labels and lamps on the picture. The choice is remembered on that device only, for every dashboard there, so a wall screen in the hall can have large text while your phone stays as it is. The button is hidden in kiosk mode: set the size first, then start kiosk mode. A card in another dashboard follows the same choice. The setup guide and placement mode keep their normal size.

**Keyboard.** Tab moves through the header, the buildings, rooms and lamps on the picture, and the cards. Enter or Space opens a building or a room and switches a lamp. Escape closes the room panel, and then goes back to the overview. When the room panel closes, focus returns to the room it was opened from.

**Screen readers.** Buildings, rooms and lamps are buttons with names. Lamps say whether they are on, rooms say their temperature, and the price chart and the temperature graph are read as a sentence (now, lowest, highest).

## Wall screens and tablets

**Kiosk mode** shows only the dashboard. Open it with `?kiosk` at the end of the address (`http://homeassistant.local:8123/home?kiosk`) or tap **Kiosk mode** in the header and then **Start kiosk mode**. It:

- hides Home Assistant's sidebar on that device (the same setting as Home Assistant's own *hide sidebar*, stored in that browser only),
- hides the dashboard's buttons, keeping the views and the clock,
- goes full screen on the first touch, where the browser allows it.

Hold the clock for two seconds to leave kiosk mode; the sidebar comes back. A device left in kiosk mode starts in it again.

**A dedicated tablet or wall screen**

1. Create a Home Assistant user for the screen (*Settings → People → Add person*, allow login, not an administrator). Then the screen has its own login, and the setup tools are not shown on it.
2. Log in as that user on the tablet and open the dashboard with `?kiosk`.
3. Make the dashboard the start page: in the companion app under *Settings → Companion app*, or in the browser as its home page.
4. Lock the tablet to the app: **iPad** with *Guided Access* (Settings → Accessibility); **Android** with *screen pinning*, or a kiosk browser such as Fully Kiosk Browser pointed at the `?kiosk` address.
5. Keep it powered and set auto-lock to *Never*. The dashboard keeps the screen awake while it is visible, where the browser allows it.

**Idle mode.** In kiosk mode the dashboard goes back to the overview after two minutes without touch, closing open panels. With night hours set in the setup guide's **Wall screen** step it also dims at night; a touch or a motion sensor wakes it.

**Doorbell.** With a doorbell and a camera set in the **Wall screen** step, the camera opens in a window when the doorbell rings, and closes by itself. **Test the doorbell** under the **Kiosk mode** button shows the window on that screen without ringing anything.

**Older tablets.** If the picture stutters, tap **Kiosk mode** on the tablet and set **Light mode on this device** to On, or add `?lite` to the address (`http://homeassistant.local:8123/home?kiosk&lite`): light mode drops blur, blending and animation. The tablet remembers it. Auto turns it on by itself for slow devices.

### Performance

The dashboard is measured on a large test home (3 floor plans, 40 rooms, 120 lamps, 60 sensors) in Chromium slowed down four times, like an old wall tablet. It has to start in under 2 seconds with under 4,000 elements on the overview, and while states change the three longest freezes in 30 seconds must average 100 ms or less, with none over 150 ms (a slowed-down test machine has hiccups of its own). To stay there:

- Floor plans are built the first time you open them, not at start.
- Changes from Home Assistant are drawn once per screen refresh, however many arrive at once.
- While the page is hidden (another tab, a switched-off screen) or the night dim is on, animations and the dashboard's own timers rest, and nothing is redrawn until it shows again.

**Light mode** turns off, on top of that:

- blur and all other filters, including the evening darkening of the pictures (a plain dark layer does it instead),
- blending of light with the picture (lamps, windows and solar are drawn over it),
- every animation and transition: the energy flow dots, the solar shimmer, pulsing alarms, rain and snow, the roof lift,
- the window glow, the facade wash of wall lamps and the weather veil.

In landscape at 1024 pixels or wider the dashboard fills the screen without scrolling. On a phone, pinch with two fingers to zoom into the picture or a floor plan, and drag to move around; **Reset zoom** goes back. iPad Safari has no full screen for web pages; use the companion app, or *Add to Home Screen*, for the most screen space.

## Upgrading

**From the Marketplace.** A new version is offered with your other updates in Home Assistant's settings, like for any other integration (HACS before Home Assistant 2026.11). What each version changes is in the [changelog](../CHANGELOG.md).

**Restart or reload.** Home Assistant may ask for a restart after updating an integration. A restart is needed when the update changed the part that runs inside Home Assistant (the goodnight action, the sensor, the setup of the dashboards); when only the dashboard itself changed, reloading the dashboard page is enough, and the restart can wait. The changelog ends each version with which of the two it needs. Reload each screen that shows the dashboard, and once on a dashboard with the card, so they all run the new version.

**Your dashboards are kept.** An update does not touch `<config>/planview_dash/sites/`: your settings and pictures stay as they are. When a version changes the layout of `site.json`, it upgrades older files by itself as they are opened. The names you can type into Home Assistant, such as the card's options and the goodnight action, keep working: see [Stable in 1.x](configuration.md#stable-in-1x).

**Going back to an older version.** A dashboard saved by the newer version opens read-only in the older one, with a note saying so, and is never saved over. Update again to change it.

**Installed by hand.** Copy the new `custom_components/planview_dash` over the old one, then restart Home Assistant.

**From SmartHomeDash**, PlanView Dash's earlier name, once:

1. In the Marketplace, remove SmartHomeDash and install PlanView Dash (see [step 1](#1-install-the-integration)). Delete `custom_components/smarthomedash` if it is still there, and restart Home Assistant.
2. **Settings → Devices & services → Add integration → PlanView Dash** finds the dashboards set up under the old name and offers to move them over, with their names, addresses, settings and pictures. The folder `<config>/smarthomedash/` becomes `<config>/planview_dash/`.
3. By hand, where you use them: `smarthomedash:` in `configuration.yaml` becomes `planview_dash:`, `custom:smarthomedash-card` becomes `custom:planview-dash-card`, and `smarthomedash.goodnight` in automations and scripts becomes `planview_dash.goodnight`. Settings on each screen (text size, kiosk mode, unsaved drafts) come along by themselves.

## Troubleshooting

Something not showing, a lamp that does not glow, an energy flow pointing the wrong way, a card that cannot find its dashboard: see [Troubleshooting](troubleshooting.md), which also says how to report a problem.
