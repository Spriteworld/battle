/** Thrown for invalid configs and invalid submitted responses. Battle state is unchanged. */
export default class BattleError extends Error {
  constructor(message) {
    super(message);
    this.name = 'BattleError';
  }
}
