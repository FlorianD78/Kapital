# Kapital

Jeu de simulation d'entreprise jouable dans le navigateur. Vous créez votre société, prospectez, signez des contrats, recrutez, livrez des projets et faites grandir l'entreprise jusqu'au grand groupe coté en bourse.

## Lancer le jeu

Prérequis : Node.js 18 ou plus récent.

```bash
npm install
npm run dev            # serveur de développement → http://localhost:5173
```

Autres commandes :

```bash
npm test               # scénario obligatoire de bout en bout + simulation de 3 ans
npm run build          # vérification TypeScript + build de production dans dist/
npm run build:single   # un seul fichier HTML autonome dans dist-single/index.html
npm run preview        # sert le build de production
```

`dist-single/index.html` s'ouvre directement, sans serveur (double-clic). Il peut aussi être hébergé tel quel.

## Architecture

```
src/
├── engine/                  # moteur de jeu, en TypeScript pur, sans React
│   ├── types.ts             # modèle de données (100 % sérialisable)
│   ├── core.ts              # RNG déterministe, calendrier, journal comptable, notifications
│   ├── data/                # secteurs, métiers, besoins, locaux, pays, formations
│   ├── generators.ts        # génération des clients, besoins, candidats, cibles d'acquisition
│   ├── systems/
│   │   ├── finance.ts       # facturation, encaissements, prêts, charges, indicateurs, valorisation
│   │   ├── commercial.ts    # campagnes, prospects, devis, négociation, demandes entrantes, appels d'offres
│   │   ├── projects.ts      # vitesse, qualité, rendements décroissants, livraison, satisfaction
│   │   ├── hr.ts            # recrutement, salariés, formation, fatigue, satisfaction, démissions
│   │   ├── events.ts        # événements aléatoires avec choix et conséquences
│   │   ├── delegation.ts    # automatisation par les responsables de département
│   │   ├── meetings.ts      # rapports de réunion générés depuis les données réelles
│   │   ├── progression.ts   # paliers, réputation, expérience du dirigeant, objectifs
│   │   └── strategy.ts      # direction, locaux, informatique, R&D, filiales, levée de fonds, IPO
│   ├── simulation.ts        # moteur de simulation quotidienne (ordre de mise à jour des systèmes)
│   ├── newGame.ts           # création de partie et migrations de sauvegarde
│   └── save.ts              # interface SaveRepository + implémentation locale
├── store/gameStore.ts       # état centralisé (Zustand + Immer) : toute mutation passe par `act`
└── ui/                      # interface React
    ├── office/OfficeMap.tsx # plan des locaux vu de dessus (SVG), pièces cliquables
    ├── departments/         # un module par département (Direction, Commercial, RH, Finance…)
    ├── modals/              # devis, campagne, recrutement, fiches salarié/projet/client, événements
    └── screens/             # menu principal, création d'entreprise, écran des locaux
tests/scenario.test.ts       # scénario obligatoire du cahier des charges, joué sur le moteur réel
```

Principes :
- Le moteur ne connaît pas l'interface. Chaque action du joueur est une fonction `(state, …) => ActionResult` qui modifie l'état et renvoie un message clair ou une erreur explicative (trésorerie, capacité, compétences, palier…).
- Toutes les données affichées sont calculées depuis l'état : aucun tableau n'est rempli de données fictives.
- L'aléatoire est déterministe (graine stockée dans la sauvegarde), ce qui rend les tests reproductibles.

## Boucle de jeu

1. **Prospection** (direction commerciale) : budget, cible, territoire, taille, besoin, durée, commerciaux, qualité → des prospects apparaissent chaque jour.
2. **Contact → rendez-vous → besoin** : chaque action prend du temps et consomme la capacité commerciale.
3. **Devis** : prix, délai, acompte, paiement, pénalités, garantie, options. La probabilité d'acceptation et la marge prévue sont calculées en direct.
4. **Négociation** : le client accepte, refuse ou fait une contre-proposition.
5. **Contrat signé** : le projet est créé automatiquement, l'acompte facturé.
6. **Production** : affectez des salariés. La vitesse dépend des compétences, de l'expérience, de la motivation, de la fatigue, de l'équipement, du chef de projet, avec des rendements décroissants au-delà de l'équipe idéale.
7. **Livraison** : la qualité et le respect des délais déterminent la satisfaction, les pénalités, les litiges, la réputation, les recommandations et les besoins futurs du client.
8. **Encaissement** : le chiffre d'affaires est enregistré à la facturation, la trésorerie à l'encaissement (retards et impayés possibles).

Les contrats récurrents sont facturés chaque mois au prorata du service rendu (plein tarif à partir de 90 %) ; un service insuffisant dégrade la réputation et peut entraîner une résiliation.

Les salaires, loyers, charges et emprunts sont prélevés en fin de mois. Si la trésorerie reste 30 jours sous le découvert autorisé, c'est la faillite.

## Délégation aux responsables

À partir du palier « Petite entreprise », chaque responsable de département peut automatiser son service, selon des règles que vous fixez (onglet « Délégation » de chaque département, synthèse dans la direction générale) :

| Responsable | Automatise | Règles |
|---|---|---|
| Opérations | affectation des salariés libres, libération des personnes devenues inutiles sur un projet, chefs de projet, accélération des projets en retard, livraisons | taille d'équipe max, projets simultanés par personne |
| RH | recrutement selon le plan de charge (ou effectifs fixés), entretiens, offres, refus, congés au-delà d'un seuil de fatigue ; **politique sociale** : rétention des salariés prêts à partir, promotions, révision annuelle des salaires, entretiens annuels, démissions traitées (contre-proposition aux éléments clés), budget qualité de vie, prime collective si le moral s'effondre ; **plan de formation** : management des responsables, certifications avant promotion, numérique, juniors | seuil de charge, niveau, canal, dépassement salarial max, enveloppe d'augmentations (% de la masse salariale), augmentation max, contre-proposition max, budget qualité de vie par salarié, budget formation (% de la masse salariale), absents simultanés max |
| Commercial | contacts, relances, rendez-vous, devis (préparés à valider ou envoyés), négociation ; **prospection ciblée** : campagnes sur les segments (secteur × taille) qui rapportent le plus de marge par euro investi, besoins orientés vers les équipes disponibles, qualité des fichiers adaptée à la charge des commerciaux | marge minimale, remise max, intérêt minimal, budget par campagne, campagnes en parallèle, ciblage auto ou manuel (secteurs, tailles), territoire, besoins, qualité |
| Finance | relances des factures échues, recouvrement des impayés | délais |

L'efficacité dépend de la compétence du responsable (débit quotidien, justesse de l'estimation des budgets clients, salaires offerts). Un responsable absent met sa délégation en pause. Le commercial refuse de chiffrer quand la marge minimale est intenable ou que le carnet de commandes est plein. Chaque action est tracée dans le journal du département.

Sans responsable, deux actions ponctuelles restent disponibles : « Affecter automatiquement » sur un projet et « Équilibrer la charge » dans les opérations.

## Progression

| Palier | Conditions | Débloque |
|---|---|---|
| Entreprise individuelle | départ | prospection TPE/PME, domicile, coworking, petit bureau |
| Petite entreprise | 3 personnes, 40 k€ de CA cumulé | clients ETI, responsables de département, plateau de bureaux |
| PME | 10 salariés, 800 k€ de CA sur 12 mois, réputation 40 | grands comptes, administrations, appels d'offres, levée de fonds, agences, R&D, nouvelles activités |
| Grande entreprise | 50 salariés, 8 M€ de CA, réputation 55 | international, acquisitions, filiales, sièges régional et national |
| Grand groupe | 250 collaborateurs (groupe), 40 M€ consolidés, une filiale | holding, fusions, campus |
| Introduction en bourse | 50 M€ de CA consolidé, résultat positif, marge ≥ 3 %, dette < 60 % du CA, réputation 60 | audits (120 jours), puis cotation |

## Sauvegarde

- Sauvegarde automatique chaque semaine de jeu, plus 3 emplacements manuels (`localStorage`).
- Export et import en JSON pour changer d'appareil.
- Pour un stockage serveur, il suffit d'implémenter l'interface `SaveRepository` (`src/engine/save.ts`) et de l'injecter dans le store.

## Tests

`npm test` joue le scénario obligatoire (§22) de bout en bout : création d'une société de logiciel avec 100 000 €, recrutement de deux développeurs et d'un commercial, campagne auprès des agences immobilières, rendez-vous, besoin « Logiciel de gestion immobilière », devis, négociation, contrat, projet créé automatiquement, affectation, accélération avec un 3e développeur, effet des compétences sur la qualité, livraison, paiement, mise à jour des finances, réputation, nouveau besoin du client, réinvestissement. Un second test simule 3 ans d'activité sans valeur incohérente. `tests/delegation.test.ts` fait tourner une entreprise 150 jours sans aucune intervention du joueur, uniquement par délégation, puis vérifie qu'un départ est remplacé.

## Étendre le jeu

- **Nouveau secteur** : ajouter une entrée dans `SECTORS` (`engine/data/sectors.ts`) avec ses métiers et ses besoins.
- **Nouvel événement** : ajouter un `EventDef` dans `engine/systems/events.ts` (poids, conditions, choix, effets).
- **Nouvelle action de département** : écrire la fonction dans le système concerné, puis l'exposer dans le module `ui/departments/…`.

## Groupe & agences

Vue « Groupe & agences » (`src/ui/departments/Group.tsx`, moteur `src/engine/systems/agencies.ts`).

| Élément | Fonctionnement |
|---|---|
| Rattachement | Un client signé dans la région d'une agence (ou dans sa zone, à l'étranger) donne un projet rattaché à l'agence (`Project.siteId`). La délégation Opérations staffe d'abord avec l'équipe locale (un déplacement compte comme 1,5 projet de charge). |
| Locaux | Format bureau (30 postes) → agence (60) → pôle régional (120) ; postes, confort 1-5 (satisfaction de l'équipe locale), loyer selon le format (×1,6 à l'étranger). |
| Directeur d'agence | Confirmé au moins, pas responsable de département au siège. Il recrute l'équipe locale selon la charge de l'agence (2 campagnes à la fois, hors capacité RH du siège), fait les entretiens et les offres, prospecte la région avec les commerciaux de l'agence. Sans directeur : −3 de satisfaction pour l'équipe locale. Formé au management : +3. |
| Délégation RH du siège | Ne recrute plus pour les agences dirigées (leur charge, leurs effectifs et leurs postes sortent de son périmètre). Siège plein : les recrues vont dans une agence sans directeur qui a de la place. |
| Recrutement international | Après l'expansion internationale : +50 % de candidatures, profils meilleurs, coût ×1,6, préavis +20 j, prétentions +6 %, relocalisation 6 000 € (sauf pour une agence à l'étranger). |
| Comptes par entité | Chaque mois : CA des projets rattachés, salaires chargés, loyers, achats et sous-traitance par établissement ; coût des salariés prêtés à un autre établissement refacturé (« mises à disposition ») ; frais de structure au siège. Historique mensuel des filiales (CA, résultat, effectif, marge). |
| Organigramme | Dirigeant → responsables de département du siège et directeurs d'agence → équipes. |
| Pilotage | Onglet « Pilotage » : meilleure marge, plus forte croissance, entité à surveiller ; alertes (agence en perte 3 mois de suite, sans directeur, pleine ; filiale en perte 3 mois de suite, sans dirigeant), notifiées une fois à la clôture du mois ; classement trimestriel des entités (CA, croissance vs trimestre précédent, résultat, marge, CA par personne). |
| Filiales pilotées (`src/engine/systems/subsidiaries.ts`) | Dirigeant externe (honoraires de chasse 20 %) ou cadre senior du siège ; stratégie croissance / équilibre / rentabilité ; dividende mensuel 0-100 % (la trésorerie conservée finance jusqu'à +5 pts de croissance) ; dividende exceptionnel (réserves seulement, pas le capital injecté) ; augmentation de capital ; ouverture du capital (51 % minimum) et rachat des minoritaires. Par défaut (sans dirigeant, équilibre, 100 %), une filiale se comporte exactement comme avant. |

## Mobile

Barre du bas (Jour +1, Locaux, Projets, Commercial, RH, Menu avec toutes les rubriques et leurs alertes), fenêtres en plein écran, zones sûres iOS, première colonne des tableaux fixe pendant le défilement, pause automatique quand l'onglet est masqué. Manifeste et icônes dans `public/` : le jeu s'installe sur l'écran d'accueil depuis Vercel.

## Patrimoine & bourse (fin de partie)

Onglet **Patrimoine & bourse** : de quoi jouer une fois l'entreprise automatisée.

| Activité | Palier | Ce qu'on y fait |
|---|---|---|
| Placements | PME | Monétaire, obligations d'État et d'entreprises, fonds actions, or. Taux directeur et indices qui bougent chaque mois (krachs, crises). Mandat de gestion automatique (profil prudent/équilibré/dynamique). |
| Immobilier de rendement | Grande entreprise | Annonces d'immeubles, achat comptant ou à crédit (70 %, 20 ans), loyers, vacance, travaux, revente avec plus-value. |
| Capital-risque | Grande entreprise | Dossiers de start-ups, audit, prise de participation, tours de table (réinvestir ou être dilué), faillites et rachats. |
| Bourse | Société cotée | Objectifs trimestriels (prudents/réalistes/ambitieux), dividende, rachat d'actions, augmentation de capital, cession des titres du dirigeant, conseil d'administration (révocation possible), OPA hostiles. |
| Fondation | Grande entreprise | Mécénat par cause : réputation, motivation, investisseurs ESG ; 60 % de réduction d'impôt. |
| Ambitions | — | 20 objectifs de long terme (CA, capitalisation, fortune, patrimoine, impact). |

Les revenus du patrimoine (intérêts, loyers, plus-values) entrent dans le résultat mais pas dans le chiffre d'affaires ; le patrimoine net entre dans la valorisation.

## CI/CD (GitHub Actions)

| Workflow | Déclencheur | Ce qu'il fait |
|---|---|---|
| `ci.yml` › **verify** | chaque push sur `main` et chaque pull request | `npm ci`, typage (`tsc`), tests (`vitest`, rapport JUnit), build web et build fichier unique, tailles dans le résumé, builds en artefacts |
| Vercel (intégration Git) | push sur `main` / branche ou PR | `main` : déploiement de production ; autres branches : prévisualisation, lien posté sur la PR par Vercel |
| `release.yml` | tag `vX.Y.Z` | vérifie, construit et publie une release GitHub avec `kapital-vX.Y.Z.html` (jeu en un seul fichier) et l'archive du build web |
| `dependabot.yml` | hebdomadaire / mensuel | mises à jour npm groupées et actions GitHub |

En local, `npm run ci` enchaîne les mêmes vérifications.

### Déploiement

Le projet Vercel `kapital` est relié au dépôt GitHub : chaque push sur `main` part en production, chaque autre branche reçoit une prévisualisation. Aucun secret à configurer côté GitHub.

Pour ne promouvoir en production que les commits dont la CI est verte : Vercel › projet › Settings › Deployment Checks, ajouter le check « Typecheck, tests & build ».

Sauvegardes sur la version web : elles sont stockées dans le navigateur (IndexedDB), propres à chaque appareil. L'export/import `.json` permet de transférer une partie. La sauvegarde en ligne n'existe que dans la version artefact Claude.

## Performances des grosses parties

- La simulation travaille directement sur l'état (sans copie Immer) ; les recherches par identifiant passent par des index (`src/engine/lookup.ts`).
- La délégation calcule les charges des salariés une fois par passe, le plan de charge une fois par jour.
- La boucle de jeu laisse toujours au navigateur au moins autant de temps libre que la journée a pris à calculer.
- Chaque fin de mois, `src/engine/compact.ts` allège l'état : projets clos depuis plus de 6 mois retirés (le client garde ses totaux), journaux quotidiens des projets clos, factures payées depuis plus de 4 mois, devis et prospects clos, historiques des salariés limités aux 30 derniers événements.
- Les longues listes de l'interface s'affichent par pages (« Afficher plus »).
