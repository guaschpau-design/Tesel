// Looking around through the camera (ADR-0171): the members show where they are on the picture as
// the phone turns, those out of it at its side; a tap on one guides there; lowering the phone
// goes back to the map. The test browser has no camera, so the picture behind is black, which
// the view says; the phone's orientation is handed to it as the browser would.

import type { Page } from '@playwright/test';

import { expect, shareAs, test, twoMembers, VALENCIA } from './helpers.ts';

/**
 * The phone held upright, its camera towards `heading`, or lowered flat when `beta` is small: a
 * run of readings, as a phone gives, for the view eases towards them.
 */
async function hold(page: Page, heading: number, beta = 90): Promise<void> {
  await page.evaluate(
    ({ alpha, beta }) => {
      for (let reading = 0; reading < 30; reading++) {
        window.dispatchEvent(
          new DeviceOrientationEvent('deviceorientationabsolute', {
            alpha,
            beta,
            gamma: 0,
            absolute: true,
          }),
        );
      }
    },
    { alpha: (360 - heading) % 360, beta },
  );
}

test('looking around shows a member where they are, and guides there', async ({ browser }) => {
  const { ana, berta } = await twoMembers(browser);
  // Berta, some 300 m north of Ana, shares where she is.
  await berta.context().setGeolocation({ ...VALENCIA, latitude: VALENCIA.latitude + 0.0027 });
  await shareAs(berta, 'Compartir');

  await ana.getByRole('button', { name: 'Mirar alrededor' }).click();
  await expect(ana.getByText('No se puede abrir la cámara.')).toBeVisible();
  await hold(ana, 0);
  const tape = ana.getByRole('img', { name: /^000° N$/ });
  await expect(tape).toBeVisible();
  const berta300 = ana.getByRole('button', { name: /^B Berta 3\d\d m$/ });
  await expect(berta300).toBeVisible({ timeout: 15_000 });

  // Facing south, she is behind: named at the side of the picture instead.
  await hold(ana, 180);
  await expect(ana.getByRole('img', { name: /^180° S$/ })).toBeVisible();
  await expect(berta300).toBeHidden();
  await expect(ana.getByRole('button', { name: /^Berta 3\d\d m$/ })).toBeVisible();

  // Facing her again, a tap tells how far she is and guides there.
  await hold(ana, 0);
  await berta300.click();
  await expect(ana.getByText(/^3\d\d m · unos 5 min a pie$/)).toBeVisible();
  await ana.getByRole('button', { name: 'Guíame hasta Berta' }).click();
  await expect(ana.getByRole('button', { name: /^3\d\d m$/ })).toBeVisible();

  // Lowered to look at the feet, the phone goes back to the map, still guiding.
  await hold(ana, 0, 10);
  await expect(ana.getByRole('button', { name: 'Volver al mapa' })).toBeHidden();
  await expect(ana.getByRole('button', { name: 'Mirar alrededor' })).toBeVisible();
});
