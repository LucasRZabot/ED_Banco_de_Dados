# Créditos dos modelos 3D

Modelos da biblioteca [real-3d-models](https://github.com/ChrisWu132/real-3d-models) (branch `glb`), gerados por `scripts/build-models.mjs`. Todos são **CC0 1.0** (domínio público): uso comercial livre, sem exigência de crédito. Os créditos ficam aqui por cortesia e para rastrear a origem.

Os arquivos foram simplificados com meshoptimizer e comprimidos (EXT_meshopt_compression). Props e armas ficam em `src/assets/models/`: versão `flat` (paleta do jogo, Auto/Baixo), `pbr` (texturas WebP de 512 px, Médio/Alto) e, nos props, `far`. Árvores e rochas ficam em `public/models/env/`, só em Médio/Alto, com três LODs. Auto e Baixo não baixam esses arquivos.

| Arquivo | Uso no jogo | Modelo de origem | Autor | Licença | Triângulos (origem → jogo) |
|---|---|---|---|---|---|
| `barrel.*` | Barril (vila, ruínas, floresta) | [Barrel 01](https://polyhaven.com/a/Barrel_01) | Poly Haven | CC0 1.0 | 2.682 → 999 (longe: 284) |
| `barrel_b.*` | Barril, variação | [Barrel 03](https://polyhaven.com/a/barrel_03) | Poly Haven | CC0 1.0 | 1.473 → 900 (longe: 120) |
| `crate.*` | Caixote | [Wooden Crate 01](https://polyhaven.com/a/wooden_crate_01) | Poly Haven | CC0 1.0 | 6.576 → 1.200 (longe: 366) |
| `crate_long.*` | Caixote comprido | [Wooden Crate 02](https://polyhaven.com/a/wooden_crate_02) | Poly Haven | CC0 1.0 | 5.176 → 1.200 (longe: 260) |
| `chest.*` | Baú de tesouro | [Treasure Chest](https://polyhaven.com/a/treasure_chest) | Poly Haven | CC0 1.0 | 11.998 → 2.000 |
| `saber.*` | Espada dos bandidos; drop comum/incomum | [Wooden Handle Saber](https://polyhaven.com/a/wooden_handle_saber) | Poly Haven | CC0 1.0 | 4.031 → 1.199 |
| `katana.*` | Espada dos esqueletos; drop raro/épico | [Antique Katana 01](https://polyhaven.com/a/antique_katana_01) | Poly Haven | CC0 1.0 | 6.670 → 1.200 |
| `estoc.*` | Espada Longa (Guerreiro, Cavaleiro); drop lendário | [Antique Estoc](https://polyhaven.com/a/antique_estoc) | Poly Haven | CC0 1.0 | 8.246 → 1.500 |
| `dagger.*` | Adagas (Assassino) | [Ornate Medieval Dagger](https://polyhaven.com/a/ornate_medieval_dagger) (sem a bainha) | Poly Haven | CC0 1.0 | 6.290 → 1.200 |
| `hammer.*` | Clava (goblins) | [Ornate War Hammer](https://polyhaven.com/a/ornate_war_hammer) | Poly Haven | CC0 1.0 | 5.192 → 1.500 |
| `env/oak.*.glb` | Carvalho em Médio/Alto | [Tree Small 02](https://polyhaven.com/a/tree_small_02) | Poly Haven | CC0 1.0 | 11.459 → 2.189 / 723 / 234 |
| `env/pine.*.glb` | Pinheiro em Médio/Alto | `pine_tree` ([own.mjs](https://github.com/ChrisWu132/real-3d-models/blob/main/own.mjs)) | Chris Wu (gerado por código) | CC0 1.0 | 3.142 → 1.599 / 519 / 180 |
| `env/rock.*.glb` | Rocha em Médio/Alto | [Rock 07](https://polyhaven.com/a/rock_07) | Poly Haven | CC0 1.0 | 12.000 → 1.394 / 420 / 120 |
| `env/rock_b.*.glb` | Rocha costeira, reservada | [Coast Rocks 05](https://polyhaven.com/a/coast_rocks_05) | Poly Haven | CC0 1.0 | 11.991 → 1.400 / 596 / 596 |

O código da biblioteca real-3d-models é MIT (Copyright (c) 2026 Chris Wu); só os modelos, que são CC0, entram no jogo.

Tamanho no repositório: cerca de 1,4 MB em `src/assets/models/` e 1,2 MB em `public/models/env/`.

## Personagens (skins)

Modelos rigados e animados encontrados pelo índice free-3d-assets da CodePawl (`https://assets.codepawl.com/mcp`). Todos são **CC0 1.0**. Ficam em `public/models/characters/`. O humanoid procedural permanece como fallback se o arquivo faltar.

Os GLB `web` da CodePawl para o RPG Character Pack e para a Animated Woman vieram sem UV e sem textura. As classes e a Bia/Tomé foram reexportadas no Blender a partir do pacote original CC0 do Quaternius ([OpenGameArt](https://opengameart.org/content/lowpoly-rpg-characters)), com as texturas PNG do próprio pacote. O mercador usa o GLB da CodePawl, que já traz cores por material. A caçadora usa Casual Female do [Ultimate Animated Character Pack](https://opengameart.org/content/animated-characters-pack), também CC0. O fator de cor Skin desse pacote sai quase preto no arquivo original; o GLB da Lia mantém a malha e as animações e usa a paleta da caçadora (pele, camisa verde e calça marrom).

| Arquivo | Uso no jogo | Modelo de origem | Autor | Licença | Triângulos |
|---|---|---|---|---|---|
| `rogue.glb` | Assassino | [Rogue](https://quaternius.com/packs/rpgcharacters.html) | Quaternius | CC0 1.0 | 2.326 |
| `warrior.glb` | Guerreiro | [Warrior](https://quaternius.com/packs/rpgcharacters.html) | Quaternius | CC0 1.0 | 5.402 |
| `wizard.glb` | Mago | [Wizard](https://quaternius.com/packs/rpgcharacters.html) | Quaternius | CC0 1.0 | 5.376 |
| `ranger.glb` | Arqueiro | [Ranger](https://quaternius.com/packs/rpgcharacters.html) | Quaternius | CC0 1.0 | 3.806 |
| `monk.glb` | Ferreira Bia | [Monk](https://quaternius.com/packs/rpgcharacters.html) | Quaternius | CC0 1.0 | 6.714 |
| `cleric.glb` | Alquimista Tomé | [Cleric](https://quaternius.com/packs/rpgcharacters.html) | Quaternius | CC0 1.0 | 5.104 |
| `merchant.glb` | Mercador Zé | [Male Casual](https://quaternius.com/packs/animatedmen.html) | Quaternius | CC0 1.0 | 1.854 |
| `hunter.glb` | Caçadora Lia | Casual Female, Ultimate Animated Character Pack | Quaternius | CC0 1.0 | 6.624 |

Tamanho extra no repositório: cerca de 9 MB em `public/models/characters/`.

## Não usados

- **OpenGame Game Character Database** (personagens com animações Mixamo): a [licença](https://github.com/opengamehq/game-character-database/blob/main/LICENSE.md) proíbe redistribuir os arquivos, e este repositório é público, então nenhum GLB/FBX do OpenGame foi commitado. O jogo só traz o carregador em `src/game/render3d/monsterModels.ts`. Um GLB colocado à mão em `public/models/monsters/<tipo>.glb` é tocado em Médio/Alto; sem o arquivo, o monstro procedural continua. Veja o README dessa pasta.
- **real-3d-models / pessoas** (`realistic_person`, `chinese_warrior`, `man_character`, `medieval_knight_armor` e semelhantes): CC0, mas são malhas estáticas sem esqueleto nem clipes idle/walk/attack/die, então não substituem os personagens jogáveis.
- **0 A.D.** (arqueiros, mercadores): licença CC BY-SA 3.0, share-alike; ficaram de fora em favor dos packs CC0.
- **Kenney Mini Characters**: CC0 e animados, mas a escala chibi (~0,8 unidade) destoa dos humanoides do jogo.
