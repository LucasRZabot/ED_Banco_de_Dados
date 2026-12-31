# Créditos dos modelos 3D

Modelos usados em `src/assets/models/`, gerados por `scripts/build-models.mjs` a partir da biblioteca
[real-3d-models](https://github.com/ChrisWu132/real-3d-models) (branch `glb`). Todos são **CC0 1.0** (domínio público):
uso comercial livre, sem exigência de crédito. Os créditos ficam aqui por cortesia e para rastrear a origem.

Os arquivos foram simplificados com meshoptimizer e comprimidos (EXT_meshopt_compression). Cada modelo tem uma
versão `flat` (uma cor da paleta do jogo por face, sem textura, usada em Auto e Baixo), uma `pbr` (texturas WebP de
256 px, usada em Médio e Alto) e, nos props, uma `far` (LOD distante).

| Arquivo | Uso no jogo | Modelo de origem | Autor | Licença | Triângulos (origem → jogo) |
|---|---|---|---|---|---|
| `barrel.*` | Barril (vila, ruínas, floresta) | [Barrel 01](https://polyhaven.com/a/Barrel_01) | Poly Haven | CC0 1.0 | 2.682 → 1.000 (longe: 147) |
| `barrel_b.*` | Barril, variação | [Barrel 03](https://polyhaven.com/a/barrel_03) | Poly Haven | CC0 1.0 | 1.473 → 899 (longe: 119) |
| `crate.*` | Caixote | [Wooden Crate 01](https://polyhaven.com/a/wooden_crate_01) | Poly Haven | CC0 1.0 | 6.576 → 1.200 (longe: 328) |
| `crate_long.*` | Caixote comprido | [Wooden Crate 02](https://polyhaven.com/a/wooden_crate_02) | Poly Haven | CC0 1.0 | 5.176 → 1.200 (longe: 259) |
| `chest.*` | Baú de tesouro (drop em baú) | [Treasure Chest](https://polyhaven.com/a/treasure_chest) | Poly Haven | CC0 1.0 | 11.998 → 1.996 |
| `pine.pbr.glb` | Pinheiro próximo (só Médio/Alto) | `pine_tree` ([own.mjs](https://github.com/ChrisWu132/real-3d-models/blob/main/own.mjs)) | Chris Wu (gerado por código) | CC0 1.0 | 3.142 → 1.599 |
| `saber.*` | Espada dos bandidos; drop comum/incomum | [Wooden Handle Saber](https://polyhaven.com/a/wooden_handle_saber) | Poly Haven | CC0 1.0 | 4.031 → 1.200 |
| `katana.*` | Espada dos esqueletos; drop raro/épico | [Antique Katana 01](https://polyhaven.com/a/antique_katana_01) | Poly Haven | CC0 1.0 | 6.670 → 1.200 |
| `estoc.*` | Espada Longa (Guerreiro, Cavaleiro); drop lendário | [Antique Estoc](https://polyhaven.com/a/antique_estoc) | Poly Haven | CC0 1.0 | 8.246 → 1.499 |
| `dagger.*` | Adagas (Assassino) | [Ornate Medieval Dagger](https://polyhaven.com/a/ornate_medieval_dagger) (sem a bainha) | Poly Haven | CC0 1.0 | 6.290 → 1.199 |
| `hammer.*` | Clava (goblins) | [Ornate War Hammer](https://polyhaven.com/a/ornate_war_hammer) | Poly Haven | CC0 1.0 | 5.192 → 1.500 |

O código da biblioteca real-3d-models é MIT (Copyright (c) 2026 Chris Wu); só os modelos, que são CC0, entram no jogo.

## Não usados

- **OpenGame Game Character Database** (personagens com animações Mixamo): a
  [licença](https://github.com/opengamehq/game-character-database/blob/main/LICENSE.md) proíbe redistribuir os
  arquivos, e este repositório é público, então nenhum GLB/FBX do OpenGame foi commitado. Carregar da URL oficial em
  runtime seria permitido (CORS liberado), mas cada personagem tem 150 a 200 mil triângulos e 10 a 14 MB (cerca de
  22 MB com animações), o que não cabe no estilo low-poly nem no orçamento do jogo.
