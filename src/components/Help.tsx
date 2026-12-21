import { ShieldCheck, X } from 'lucide-react'
import { IconButton } from './IconButton'
import { Modal } from './Modal'
export function Help({ onClose }: { onClose: () => void }) {
  return (
    <Modal titleId="help-title" onClose={onClose} closeKey="KeyH">
      <section className="dialog help-dialog" aria-labelledby="help-title">
        <IconButton label="Close help" onClick={onClose}>
          <X />
        </IconButton>
        <span className="eyebrow">A FEW THINGS FOR THE ROAD</span>
        <h2 id="help-title">You’re in no hurry.</h2>
        <p>No finish line, no clock, and nowhere you need to be.</p>
        <div className="key-list">
          {[
            ['W / ↑', 'Accelerate'],
            ['Shift + W / ↑', 'Boost while the charge lasts'],
            ['S / ↓', 'Brake, then reverse'],
            ['A D / ← →', 'Steer'],
            ['Space', 'Handbrake'],
            ['F', 'Toggle autodrive'],
            ['G', 'Choose assistance mode'],
            ['N', 'Drive mode: Comfort, Sport or Track'],
            ['S + W at a stop', 'Launch control in Sport or Track: release the brake to go'],
            ['+ / -', 'Adjust cruise speed'],
            ['C', 'Change camera'],
            ['J', 'Cinematic camera during autodrive'],
            ['X', 'Look behind'],
            ['T', 'Photo mode'],
            ['B', 'Horn'],
            [', and .', 'Left or right indicator, cancels as the wheel straightens'],
            ['/', 'Hazard lights'],
            ['L', 'Headlights: automatic, off, dipped or main beam'],
            ['K', 'Flash main beam'],
            ['I', 'Restart the engine after a stall'],
            ['Q / E', 'Previous / next scenery, or shift down / up with the manual gearbox'],
            ['Z', 'Neutral: rev the engine freely, press again to engage a gear'],
            ['V / Shift V', 'Random vehicle / previous vehicle'],
            ['O', 'Pull into a roadside garage'],
            ['Space / Enter', 'In the garage, skip the job or the drive in and out'],
            ['M', 'Mute / unmute sound'],
            ['U', 'Toggle mouse driving'],
            ['R', 'Return to the road'],
            ['P / Esc', 'Pause the drive'],
            ['H', 'Show or hide these keys'],
          ].map(([key, label]) => (
            <div key={key}>
              <span>{label}</span>
              <kbd>{key}</kbd>
            </div>
          ))}
        </div>
        <p>
          Pick the road in Journey settings: Winding Roads with every bend, Endless Straight with no
          turns while the scenery keeps changing, or Calm Drive with long gentle curves and a
          quieter verge. The same tab makes the road narrow, normal or wide and clears the rocks
          from beside it.
        </p>
        <p>
          Steering takes over steering assistance. Using the pedals takes over speed assistance.
          Choose assistance and one-pedal driving in Controls settings.
        </p>
        <p>
          Controller: left stick steers, right trigger accelerates, and left trigger brakes. A
          starts, B holds the handbrake, X toggles assistance, Y changes camera, and Start pauses.
          Hold the right bumper while accelerating to boost. Use the left bumper to choose
          assistance and the D-pad up/down to adjust cruise speed. Choose Custom in Controls to bind
          a wheel, separate pedals, buttons or camera controls.
        </p>
        <div className="help-note">
          <p>
            Mouse driving: move horizontally to steer, hold left click to accelerate, or right click
            to brake and reverse. Hold Shift while accelerating to boost. Adjust sensitivity in
            Controls settings.
          </p>
        </div>
        <div className="help-note">
          <p>
            Camera: drag the scenery to orbit in chase view or look around in bonnet, door and
            cockpit views. The door view rides low on the kerb side of the car, like a camera
            clamped to the door mirror. Scroll to zoom in chase view; double-click the scenery to
            reset. With mouse driving enabled, use the middle mouse button to look around. Seated
            views center again when released.
          </p>
        </div>
        <div className="help-note">
          <ShieldCheck size={19} />
          <p>
            Once you see “Offline ready”, this entire world works without the internet. Your
            preferences stay on this device.
          </p>
        </div>
      </section>
    </Modal>
  )
}
