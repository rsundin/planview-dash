# Roadmap

What is planned next, roughly in order. Plans change; ideas and votes are welcome in [Discussions](https://github.com/rsundin/planview-dash/discussions), and problems in [issues](https://github.com/rsundin/planview-dash/issues) (the dashboard's **?** button fills one in).

## 1.0: Stable

Your home as a picture, set up in the UI, with lights, heating, energy flow, electricity prices, wall screens, a card for other dashboards and seven languages. What 1.0 contains is in the [changelog](CHANGELOG.md), and what stays the same through 1.x is in the [README](README.md#what-stays-the-same). From here, 1.0.x takes fixes; new features come in 1.1 and later.

## 1.1: Music in the room, wall screens and the summer house

In beta as **1.1.0-beta.1**, published as a pre-release beside 1.0.0. Try it on a test dashboard; 1.0.x stays the release for everyday use.

- **Speakers and TVs in their rooms**: found through the room's area, a soft pulse in the album art's colour while one plays, a glow round a TV that is on. Placement mode never nags about them. In 1.1.0-beta.1.
- **Now playing in the room panel**: artwork, play/pause, previous and next, volume, source and favourites, only what each player can do. In 1.1.0-beta.1.
- **The music view on the floor plan**: tap a room to play or pause, add rooms to the group or move the music by dragging, with Music Assistant where it is there; group volume and per room. In 1.1.0-beta.1.
- **The whole house playing**: what plays where in the header, with Pause all; goodnight can pause the music and turn off the TVs. In 1.1.0-beta.1.
- **Screen profiles and guest mode** per wall screen (moved up from 1.2). In 1.1.0-beta.1.
- **The closed house** for a summer house, with frost and damp warnings, and **warm up before arrival** (moved up from 1.3). In 1.1.0-beta.1.
- **The house as screensaver** with clock, weather, the next event, warnings and what is playing (moved up from 1.2). A photo-frame mode comes later. In 1.1.0-beta.1.

## 1.2: More of the home on the picture

- **People in rooms**, from person entities and room presence sensors (off by default).
- **Doors and windows where they are**, opening on the plan and the picture.
- **Appliances**: when the washing machine is done.
- **Power per room** as an energy view of the floor plan.
- **Humidity and CO₂** as alternatives to the temperature tint.
- **Solar forecast** beside the live flow, a **car charging plan** from the cheapest hours, and an optional **capacity peak** tracker for grid companies that charge by peak.

## 1.3: Wall screens

- **Family strip**: calendar, to-do, waste collection.
- **Voice from the wall** through Assist (exploratory).
- **Alarm panel** state, with arming off by default.
- **Paper mode** for e-ink screens (exploratory).

## Later: both homes

- **Both homes at a glance**, with warnings from each (exploratory).

## Later

- A timeline to scrub through today on the picture, heating schedules per room, sunlight through windows, a daily summary written by AI (off by default), camera events with AI summaries, a community section for Home Assistant's dashboards.

The working plan with tasks and acceptance criteria is [docs/roadmap/plan.md](docs/roadmap/plan.md), where the project stands is [docs/roadmap/status-2026-11.md](docs/roadmap/status-2026-11.md), and the research behind it is [docs/roadmap/research-2026-11.md](docs/roadmap/research-2026-11.md).
