function isOnMenu(menu: string[], snack: string): boolean {
  return menu.some((name) => name.toLowerCase() === snack.toLowerCase());
}
