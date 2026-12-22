/**
 * The design studio, for the studio's own code and the tests: everything in
 * one import. A page that only needs drawing imports ./css (the root layout)
 * or ./model, so the studio's words never reach a visitor's bundle.
 *
 *   ./model     the settings, what each may hold, and which layer wins
 *   ./knobs     shape, lines, density, buttons, labels, opener, motion
 *   ./css       settings as CSS
 *   ./controls  sliders, words and ready-made settings (the studio only)
 */
export * from './model';
export * from './knobs';
export * from './css';
export * from './controls';
