import { Graph } from '../core/graph';
import type { GraphData } from '../core/types';

export async function loadGraph(): Promise<Graph> {
  const res = await fetch(`${import.meta.env.BASE_URL}graph.json`);
  if (!res.ok) throw new Error(`Could not load graph.json (HTTP ${res.status})`);
  return new Graph((await res.json()) as GraphData);
}
