# Tyre tracks and dust: first note

Work in progress.

- setup.sh ran through: both copies build here.
- Trial of the processor time in the canyon, one round: tyres and dust 0.021 ms before, 0.056 ms after, difference 0.035 ms per frame.
- Track pieces per drive 9 m beside the road in the canyon: 0 before, 2,649 after. The script measures what it should.
- Found by reading the code: a track ends hard above about 12 m/s, because the oldest pieces are used again before they fade. Tracks do not yet leave out rock, raised stones or single wheels in water.
