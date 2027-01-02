// Scales a page drawn for one screen size to fill whatever TV it runs on.
export function fitTo(width, height) {
  const fit = () => {
    const scale = Math.min(innerWidth / width, innerHeight / height);
    document.body.style.zoom = scale;
    document.documentElement.style.setProperty('--fit', scale);
  };
  fit();
  addEventListener('resize', fit);
}
