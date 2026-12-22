import { Modal } from './Modal'

const keys = [
  ['W A S D', 'Drive'],
  ['Shift', 'Boost'],
  ['Space', 'Handbrake'],
  ['F', 'Autodrive'],
  ['C', 'Camera'],
  ['R', 'Back to the road'],
  ['T', 'Photo'],
  ['P', 'Pause'],
] as const

export function Help({ onClose }: { onClose: () => void }) {
  return (
    <Modal onClose={onClose} closeKey="KeyH">
      <dl className="keys" aria-label="Keys">
        {keys.map(([key, action]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{action}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  )
}
