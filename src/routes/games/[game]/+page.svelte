<script lang="ts">
  // The TV board for a family game. The shell (pairing code, stream, wake
  // lock) is game-agnostic; each game with a `toScreen` adds its board here.
  import TableScreen from '$lib/components/games/screen/TableScreen.svelte';
  import AzulTable from '$lib/components/games/azul/AzulTable.svelte';
  import QuizTable from '$lib/components/games/quiz/QuizTable.svelte';
  import CodenamesTable from '$lib/components/games/codenames/CodenamesTable.svelte';
  import BoggleTable from '$lib/components/games/boggle/BoggleTable.svelte';
  import type { AzulRoom } from '$lib/components/games/azul/motion';
  import type { WireRoom as QuizRoom } from '$lib/games/quiz-night';
  import type { WireRoom as CodenamesRoom } from '$lib/games/codenames';
  import SnapTable from '$lib/components/games/snap/SnapTable.svelte';
  import BiscuitTable from '$lib/components/games/biscuit/BiscuitTable.svelte';
  import IronTable from '$lib/components/games/iron/IronTable.svelte';
  import DrawTable from '$lib/components/games/draw/DrawTable.svelte';
  import type { ScreenRoom as DrawRoom } from '$lib/games/draw-guess';
  import RaidTable from '$lib/components/games/raid/RaidTable.svelte';
  import type { ScreenRoom as RaidRoom } from '$lib/games/biscuit-raid';
  import type { ScreenRoom as IronRoom } from '$lib/games/iron-roads';
  import type { ScreenRoom as BiscuitRoom } from '$lib/games/biscuit-tower';
  import DerbyTable from '$lib/components/games/derby/DerbyTable.svelte';
  import type { ScreenRoom as DerbyRoom } from '$lib/games/daft-derby';
  import type { ScreenRoom as SnapRoom } from '$lib/games/snap-happy';
  import type { ScreenRoom as BoggleRoom } from '$lib/games/boggle';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();
</script>

{#if data.game === 'azul'}
  <TableScreen game="azul" title={data.title}>
    {#snippet board(room: AzulRoom, skewMs: number)}
      <AzulTable {room} {skewMs} />
    {/snippet}
  </TableScreen>
{:else if data.game === 'quiz-night'}
  <TableScreen game="quiz-night" title={data.title}>
    {#snippet board(room: QuizRoom, skewMs: number)}
      <QuizTable {room} {skewMs} />
    {/snippet}
  </TableScreen>
{:else if data.game === 'codenames'}
  <TableScreen game="codenames" title={data.title}>
    {#snippet board(room: CodenamesRoom, skewMs: number)}
      <CodenamesTable {room} {skewMs} />
    {/snippet}
  </TableScreen>
{:else if data.game === 'boggle'}
  <TableScreen game="boggle" title={data.title}>
    {#snippet board(room: BoggleRoom, skewMs: number)}
      <BoggleTable {room} {skewMs} />
    {/snippet}
  </TableScreen>
{:else if data.game === 'snap-happy'}
  <TableScreen game="snap-happy" title={data.title}>
    {#snippet board(room: SnapRoom, skewMs: number)}
      <SnapTable {room} {skewMs} />
    {/snippet}
  </TableScreen>
{:else if data.game === 'biscuit-tower'}
  <TableScreen game="biscuit-tower" title={data.title}>
    {#snippet board(room: BiscuitRoom, skewMs: number)}
      <BiscuitTable {room} {skewMs} />
    {/snippet}
  </TableScreen>
{:else if data.game === 'daft-derby'}
  <TableScreen game="daft-derby" title={data.title}>
    {#snippet board(room: DerbyRoom, skewMs: number)}
      <DerbyTable {room} {skewMs} />
    {/snippet}
  </TableScreen>
{:else if data.game === 'iron-roads'}
  <TableScreen game="iron-roads" title={data.title}>
    {#snippet board(room: IronRoom, skewMs: number)}
      <IronTable {room} {skewMs} />
    {/snippet}
  </TableScreen>
{:else if data.game === 'draw-guess'}
  <TableScreen game="draw-guess" title={data.title}>
    {#snippet board(room: DrawRoom, skewMs: number)}
      <DrawTable {room} {skewMs} />
    {/snippet}
  </TableScreen>
{:else if data.game === 'biscuit-raid'}
  <TableScreen game="biscuit-raid" title={data.title}>
    {#snippet board(room: RaidRoom, skewMs: number)}
      <RaidTable {room} {skewMs} />
    {/snippet}
  </TableScreen>
{/if}
