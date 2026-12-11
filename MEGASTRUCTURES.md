# ORVANTA — Alliance Megastructures

Megastructures are long-term alliance projects. Only an alliance founder or officer can open a project, and the alliance must control the selected sector. Members of that alliance can contribute resources from any owned planet.

| Project | Metal | Crystal | Isotope | Data | Build time | Effect |
|---|---:|---:|---:|---:|---:|---|
| Galactic Gate | 250,000 | 180,000 | 90,000 | 4,000 | 48 h | Allied sector operations travel 20% faster |
| Orbital Shipyard | 180,000 | 100,000 | 60,000 | 2,500 | 24 h | Allied ship construction 10% faster for planets in the sector |
| Research Array | 120,000 | 180,000 | 35,000 | 6,000 | 36 h | Allied research 10% faster for planets in the sector |

## Funding rules

- A sector can host at most one project of each project type.
- Contributions are integer, non-negative resource quantities.
- A contribution cannot exceed the remaining requirement for any resource.
- The contribution is transactional and idempotent.
- Donated resources are placed into project funding; all four requirements must be met before the construction timer starts.
- Current prototype policy: contributions are not refundable. The browser UI and product rules must disclose this before submission.
- The worker changes a fully funded project from `building` to `operational` after its server-side timer expires.

## Seasonal score

For megaproject contributions, one seasonal point is granted for each 1,000 cumulative resource units contributed by a player in that season. The cumulative threshold prevents users from gaining more points by splitting one donation into many smaller requests.
