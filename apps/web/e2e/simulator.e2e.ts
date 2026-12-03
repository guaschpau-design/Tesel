// The presentation simulator (ADR-0169): the app itself on a simulated world, served beside the
// app. It needs no server: its group's lives in the page.

import { expect, openMore, test } from './helpers.ts';

test('the simulator plays a show on the app itself, through a cut of the mobile network', async ({
  page,
}) => {
  await page.goto('/simulador/');
  const bar = page.getByRole('region', { name: 'Simulación' });
  const next = bar.getByRole('button', { name: 'Siguiente' });
  // The app, as that of whoever coordinates the show's group, reaching it by network and mesh.
  await expect(
    page.getByRole('button', { name: 'Grupo: Emergencias Torredembarra' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: /^Conexiones: En línea \(.+ · Malla\)$/ }),
  ).toBeVisible({
    timeout: 20_000,
  });
  await expect(bar).toContainText('Aviso naranja por lluvias');
  await expect(bar.getByRole('button', { name: '1 Calma' })).toHaveAttribute(
    'aria-current',
    'step',
  );

  // The team's work, handed out in the second moment, is in the app's own list of tasks.
  await next.click();
  await next.click();
  await expect(bar.getByRole('button', { name: '3 Cae la red' })).toHaveAttribute(
    'aria-current',
    'step',
  );
  await page.getByRole('button', { name: /^Tareas/ }).click();
  const tasks = page.getByRole('region', { name: 'Tareas' });
  await expect(tasks).toContainText('Avisar a la Residència Pere Badia');
  await tasks.getByRole('button', { name: 'Cerrar' }).click();

  // The third moment cuts the network: the app says so itself, and goes on over the mesh.
  await expect(bar).toContainText('Sin red móvil');
  const network = bar.getByRole('switch', { name: 'Red móvil' });
  await expect(network).toHaveAttribute('aria-checked', 'false');
  await expect(
    page.getByRole('button', { name: 'Conexiones: Por la malla (Malla)' }),
  ).toBeVisible();

  // An SOS of the fourth moment arrives over the mesh, ahead of everything else on it.
  await next.click();
  await expect(page.getByRole('region', { name: 'SOS' })).toContainText('SOS · Anna · Médica', {
    timeout: 30_000,
  });

  // The presenter brings the network back: the app is on its server again at once.
  await network.click();
  await expect(page.getByRole('button', { name: /^Conexiones: En línea/ })).toBeVisible();
  await expect(bar).not.toContainText('Sin red móvil');
});

test('the simulator opens at the moment its address asks for, with what came before as past', async ({
  page,
}) => {
  await page.goto('/simulador/?momento=6');
  const bar = page.getByRole('region', { name: 'Simulación' });
  await expect(bar.getByRole('button', { name: '6 Informe' })).toHaveAttribute(
    'aria-current',
    'step',
  );
  await expect(bar.getByRole('button', { name: 'Siguiente' })).toBeDisabled();
  // The diary of the app holds the whole operation, the SOS of the fourth moment included.
  await openMore(page, 'Diario de la operación');
  await expect(page.getByRole('region', { name: 'Diario de la operación' })).toContainText(
    'Caída en una acera inundada',
  );
});

test('the simulator keeps away from the groups of a device that uses Tesel', async ({ page }) => {
  await page.goto('/simulador/');
  await expect(
    page.getByRole('button', { name: 'Grupo: Emergencias Torredembarra' }),
  ).toBeVisible();
  // The app beside it starts as on a new device: the simulator's group is not in its database.
  await page.goto('/');
  await expect(page.getByRole('dialog', { name: 'Te damos la bienvenida a Tesel' })).toBeVisible();
});
