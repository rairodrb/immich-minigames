"""Every Guessr mode's game class - the one list to extend when adding a mode."""

from games.guessr.dateguessr import DateguessrGame
from games.guessr.fullguessr import FullguessrGame
from games.guessr.game import GuessrGame
from games.guessr.geoguessr import GeoguessrGame

GAME_CLASSES: dict[str, type[GuessrGame]] = {
    game.mode: game for game in (GeoguessrGame, DateguessrGame, FullguessrGame)
}
