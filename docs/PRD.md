# PRD: Hidden Guard

Last updated: 2026-12-29

What the game should be. The content was set by the user, except for the sourced facts about the vaccine and the parts marked **Proposed** (an idea waiting for the user's decision) or **To decide** (not settled yet). How each point came about is in [LOG.md](LOG.md).

## Summary

Hidden Guard is an educational game in Polish and English. The player pilots a helper drone inside a human body and, mission by mission, helps it build resistance to influenza. By the end they should understand how a flu vaccination works and why it is worth having.

## Goal

Raise awareness of how vaccination works. The player should leave with three things:

1. **A flu vaccination is not an infection with flu.** It cannot give you the flu.
2. **It is training.** The immune system gets to know the virus in advance, so it reacts faster when the real one arrives.
3. **It is worth doing.**

How we will measure whether this worked: **to decide**.

## Audience

School-age teenagers, and adults in their 20s and 30s. Not medical students: no prior knowledge is assumed, and the game is not a biology course.

The exact age range for schools: **to decide**.

## Story

A new technology makes it possible to send helper drones into the human body. Their operators, the player among them, carry out missions that help the body become more resistant. The game focuses on vaccination against influenza.

## Gameplay

- The player completes missions made up of tasks.
- Missions take place in different tissues of the body.

The list of missions, the tissues, what the player does in a task, how they can fail and how long a mission lasts: **to decide**.

## Style

Homeworld and space opera combined with the organic world inside the body. Inspiration only: no Homeworld assets, logos or names.

## Realism

Realism matters, and so do spectacle, gameplay and simplicity. This is a product for the general public, so simplifying is fine.

**Proposed** limit: a simplification may leave things out or change scale and time, but must not leave the player believing something false about vaccination.

## Languages

Polish and English. Every text the player sees or hears exists in both.

Which language starts by default and how to switch: **to decide**.

## Facts the game relies on

Checked on 2026-12-29. They still need a review by a medical professional before release (reviewer: **to decide**).

| Fact | Source |
|---|---|
| A flu vaccine cannot cause flu. Injected vaccines contain killed virus or a single flu protein | [CDC, misconceptions](https://www.cdc.gov/flu/prevention/misconceptions.html) |
| The nasal vaccine is different: it contains live but weakened virus, which does not cause the illness | [CDC, misconceptions](https://www.cdc.gov/flu/prevention/misconceptions.html) |
| In Poland in the 2026/27 season only inactivated injected vaccines are available; the nasal one is not | [Medycyna Praktyczna, 2026/27 guidelines](https://www.mp.pl/szczepienia/artykuly/wytyczne/grypa-wytyczne/451158,profilaktyka-grypy-za-pomoca-szczepien-w-sezonie-20262027) |
| Protection starts about two weeks after vaccination | [CDC, key facts](https://www.cdc.gov/flu/vaccines/keyfacts.html) |
| It is repeated every year because immunity fades and the virus changes | [CDC, key facts](https://www.cdc.gov/flu/vaccines/keyfacts.html) |
| It does not prevent every case. It lowers the risk of falling ill, and those who do fall ill tend to have a milder illness | [CDC, key facts](https://www.cdc.gov/flu/vaccines/keyfacts.html) |

What this means for the wording:

- Say "the vaccine cannot give you the flu". Avoid "there is no virus in the vaccine": the usual ones are made from killed virus.
- Do not promise full protection.

## Technology

The current builds (`src/` and `versions/0.1`) are a proof of concept. They show that a large living cell can be flown through in a browser, also on a weak graphics card. Their content, name and rules are not requirements for Hidden Guard. How they work is in [ARCHITECTURE.md](ARCHITECTURE.md).

Which parts to keep, and which devices the game must run on: **to decide**.

## Open questions

1. What do the drones do, and what does the body do itself? If the drones create the immunity, the player may conclude that the vaccine alone is not enough. **Proposed:** the vaccine and the immune system do the work; the drones scout, escort and clear the way.
2. What are the missions, in what order, and in which tissues?
3. What does the player do besides flying and scanning?
4. How long is the whole game, and is it played in one sitting (for example during a lesson)?
5. Where will people find it: school, a website, a campaign?
6. How do we check that players understood the message?
7. Who reviews the medical content?
