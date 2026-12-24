import { describe, expect, it } from 'bun:test';
import { STEP_HEIGHT } from '@/core/workflow-draft';
import { defaultWorkflow } from '../../../../../dev/mock-workflow';
import { fitViewport, freeArea, MAX_ZOOM, MIN_READABLE_ZOOM, reveal } from '.';

describe('fitViewport', () => {
  const { nodes } = defaultWorkflow();

  it('centres a graph that fits', () => {
    const { x, y, zoom } = fitViewport(nodes, STEP_HEIGHT.run, { width: 1440, height: 800 });
    expect(zoom).toBe(1);
    expect([x, y]).toEqual([32, 152]);
  });

  it('enlarges a graph on a large canvas, up to the largest zoom', () => {
    const { zoom } = fitViewport(nodes, STEP_HEIGHT.run, { width: 4000, height: 2000 });
    expect(zoom).toBe(MAX_ZOOM);
  });

  it('starts at the left when the whole graph would be too small to read', () => {
    const { x, zoom } = fitViewport(nodes, STEP_HEIGHT.run, { width: 343, height: 500 });
    expect([x, zoom]).toEqual([32, MIN_READABLE_ZOOM]);
  });

  it('survives an empty workflow', () => {
    expect(fitViewport([], STEP_HEIGHT.idle, { width: 100, height: 100 }).zoom).toBe(1);
  });
});

describe('reveal', () => {
  const free = freeArea({ width: 1400, height: 600 });
  const viewport = { x: 0, y: 0, zoom: 1 };

  it('leaves the graph where it is when the step is already visible', () => {
    expect(reveal({ x: 500, y: 200 }, 96, viewport, free)).toEqual(viewport);
  });

  it('moves a step out from under the panel, and back in from the left', () => {
    expect(reveal({ x: 1200, y: 200 }, 96, viewport, free).x).toBe(1080 - 16 - 176 - 1200);
    expect(reveal({ x: -50, y: 200 }, 96, viewport, free).x).toBe(66);
  });

  it('keeps a step below the editing bar', () => {
    expect(reveal({ x: 500, y: -100 }, 96, viewport, free).y).toBe(172);
  });

  it('moves a step above the sheet on a phone', () => {
    const phone = freeArea({ width: 340, height: 500 });
    expect(phone).toEqual({ width: 340, height: 200 });
    expect(reveal({ x: 20, y: 300 }, 96, viewport, phone).y).toBe(200 - 16 - 96 - 300);
  });
});
