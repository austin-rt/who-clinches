const MARCH = 2;

export const getSeasonByDate = (): number => {
  const now = new Date();
  return now.getMonth() >= MARCH ? now.getFullYear() : now.getFullYear() - 1;
};
