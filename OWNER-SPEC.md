# Cyber Roads — product owner specifications

This file records the owner's current direction. When the owner changes a decision, replace the affected text here. Keep implementation status, experiments, and release history in the engineering log.

## The experience

Cyber Roads is a relaxed browser game about spending time in Meridian City. Players can drive or fly their hovercar wherever they like, at their own pace. There is no required destination, objective, score, or reward system. Exploration itself is the experience.

Meridian should feel visually impressive, atmospheric, and grounded in cyberpunk. Vehicles, architecture, signs, surfaces, weather, and lighting should feel like parts of the same city. Avoid arcade styling. City layout and detailing are the highest priorities. Other areas can progress in the background.

## Current milestone and review gate

1. Design roads first, with Upper-class Residential as the first inland district to inspect. Public infrastructure follows road review. Defer waterfront design until the owner returns to it. Districts are the building blocks of an infinite, procedurally generated Meridian. The dedicated urban-planning thread develops the map and its infrastructure. Publish the **building-free** version to the existing GitHub Pages game for the owner's flight review.
2. **Wait for the owner's next prompt** before developing building assets. Rebuild them one district at a time.

## Geography and street planning

- Generate districts from jittered Voronoi sites on a coarse grid. District boundaries carry shared arterial roads. Compute each chunk independently from the world seed and its coordinates, including any surrounding sites it needs. Generation order must not affect the result.
- Derive district type and interior street orientation from the site hash. Use low-frequency spatial noise and proximity to regional cores for a smooth density field. Fit rotated, gently warped street grids inside cells. Vary spacing, curvature and hierarchy by district character.
- Elevated highways can follow district edges or join centers. Keep ground roads, elevated corridors, later skybridges, and future roof space on distinct layers with flight clearance. After the road and public-infrastructure stages, subdivide blocks into lots and derive building archetypes and heights from district type and density.
- Keep both land and water. Include broad expanses of sheltered harbor water on the scale the owner associates with Hong Kong, and narrow rivers only a few meters across. Give Riverfront Commercial a recognizable river frontage and Docklands a working harbor. Water and its banks should read clearly from the hovercar.
- Plan district details at the level visible to the player. Specify frontage, massing, access, and public space. Leave individual tenants unspecified unless they change the visible design. Give district drawings a map key.
- Give every piece of infrastructure an identifiable purpose. Placement should follow who or what needs access, the destinations being connected, and the geography. Use curves in streets, waterfronts, and routes where the terrain or the journey calls for them.
- Plan passenger transit around the strongest boarding and alighting demand. Routes must turn smoothly, with no right-angle corners. The owner favors a monorail or hovering system over conventional rails. The exact guideway design is open.
- Give every district access to the full hierarchy of elevated expressways, arterial roads, collectors, local streets, and alleyways. Vary infrastructure investment with the district's means and use. Industrial areas and the Slums get a leaner network. Wealthier districts can support skybridges, pedestrian decks, and more elaborate stations. Locate passenger service according to travel demand across districts.
- Give districts distinct street patterns. The Slums should feel organically built over time. Corporate streets should have a deliberate, rigid plan, such as a grid or radial layout. The planner chooses the appropriate forms for other districts.
- Blend neighboring districts through their streets, public spaces, and infrastructure. Keep wealthy and poor districts geographically separated, especially Upper-class Residential and the Slums.
- Design blocks for dense, connected frontages. Buildings should meet the street and each other in plausible ways. Give space between them a recognizable use. Preserve space for access and for the player to explore.

## Districts

| District | Design direction |
| --- | --- |
| Japantown | Japanese futurism |
| Chinatown | Chinese urban maximalism |
| Corporate district | Neo-futurism |
| Slums | Improvised architecture |
| Mass housing district | Brutalism |
| Industrial district | Industrial utilitarianism |
| Upper-class residential district | Dense organic futurism. Join residential frontages at street level and put the main gardens on future roof terraces and stepped podiums. Keep ground-level public spaces compact. |
| Entertainment district | Commercial maximalism |
| Technology bazaar | High-tech architecture |
| Docklands | Maritime industrial architecture and a working waterfront |
| Riverfront Commercial | Commercial frontage on the river, with a recognizable relationship to the water |

## Building assets and detailing

- Rebuild the building assets for their districts. Each building should make sense on its site and belong to the same city as its neighbors. Repetition that the player can readily spot breaks that effect.
- Let the building's use and construction explain its form. Avoid generic buildings with arbitrary shapes attached to suggest futurism.
- Give façades enough modeled detail to hold up in ordinary flight. Materials, colors, and texture scale should communicate what a surface is made of. The owner's example is pink and blue cladding that reads as plastic beside windows copied from a skyscraper. Choose windows, proportions, and finishes for the particular building and district.
- Treat roofs as visible façades for a flying player. Give them purposeful, legible detail that fits the building below. Judge roofs from above as well as façades at street and chase height.

## Working with the owner

- The owner communicates through the Engineering Manager. Treat brainstorming as planning. Challenge weak assumptions, clarify material ambiguity, and bring consequential product or architecture decisions to the owner. Implement when explicitly asked or within the owner's standing authorization for incremental improvements. The map review gate takes precedence.
- Keep the Engineering Manager as the ongoing thread. The owner has requested one dedicated thread for this map milestone. Use temporary help for bounded work when it saves effort. Preserve active and dirty work, give simultaneous writers separate checkouts, and assign one editing owner per shared file.
- Keep a short ranked backlog based on the game and repository, plus a local record of assignments, worktree bindings, and important decisions. Choose small improvements with a visible payoff. Run independent work concurrently when useful and keep briefs and reports short.
- Explore emerging browser graphics and procedural generation, including original techniques where they improve the game. Give each experiment one implementation owner. Hand off a short research brief when the path is clear. Keep uncertain implementation isolated, evaluate its first working version in the relevant scene, measure runtime cost where material, and record the result. Integrate successful work and back out unsuccessful experiments while preserving unrelated edits.
- Check each change where the player will notice it. Use a focused reproduction or existing test for logic, an in-game view for visuals, additional review for risky changes, and a combined check when related changes land together. Reserve the full suite for broad changes and releases. Disclose meaningful verification gaps.
- Publish completed, authorized checkpoints through the existing GitHub Pages workflow at the same public URL. A push or merge to remote main publishes. Check the owner's latest instructions and current deployment state first. Verify the deployed commit and live game, then send one short checkpoint with what changed, where to see it, the live link, and the commit SHA. Sync other worktrees when requested.
- On **pause**, stop new assignments and hold unpublished work until the owner says **resume**. Preserve work in progress. Use the manager thread for continuation. The owner authorizes one T3 schedule targeting it if needed. Reconcile active runs and releases on wake, honor approval prompts and usage limits, and escalate persistent blockers. Add manual workflows only for recurring work that benefits from them. Ask before enabling other schedules, webhooks, or automated publication beyond the authorized release process.
