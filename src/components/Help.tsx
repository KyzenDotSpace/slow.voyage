import { X } from 'lucide-react'
import { IconButton } from './IconButton'
import { Modal } from './Modal'
export function Help({ onClose }: { onClose: () => void }) {
  return (
    <Modal titleId="help-title" onClose={onClose} closeKey="KeyH">
      <section className="dialog help-dialog" aria-labelledby="help-title">
        <IconButton label="Close help" onClick={onClose}>
          <X />
        </IconButton>
        <h2 id="help-title">Driving controls</h2>
        <div className="key-list">
          {[
            ['W / ↑', 'Accelerate'],
            ['Shift + W / ↑', 'Boost while the charge lasts'],
            ['S / ↓', 'Brake, then reverse'],
            ['A D / ← →', 'Steer'],
            ['Space', 'Handbrake'],
            ['Y', 'Toggle autodrive'],
            ['F', 'Toggle fullscreen'],
            ['G', 'Choose assistance mode'],
            ['N', 'Drive mode: Comfort, Sport or Track'],
            ['S + W at a stop', 'Launch control in Sport or Track: release the brake to go'],
            ['+ / -', 'Adjust cruise speed'],
            ['C', 'Change camera'],
            ['J', 'Cinematic camera during autodrive'],
            ['X', 'Look behind'],
            ['T', 'Photo mode, then Enter saves the photo'],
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
          Controller: left stick steers, right trigger accelerates, left trigger brakes. A starts, B
          is the handbrake, X assistance, Y camera, Start pause. The right bumper boosts, the left
          bumper picks the assistance, and up and down set the cruise speed.
        </p>
        <p>Mouse driving: move to steer, left button accelerates, right button brakes.</p>
        <p>Camera: drag to look around, scroll to zoom, double-click to reset.</p>
      </section>
    </Modal>
  )
}
