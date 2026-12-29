import { X } from 'lucide-react'
import { cleanName, loadName } from '../rooms/driver-name'
import { roomLimits } from '../rooms/protocol'
import { IconButton } from './IconButton'
import { Modal } from './Modal'

export interface NameQuestion {
  joining: boolean
  answer: (name: string | null) => void
}

export function NameDialog({ joining, answer }: NameQuestion) {
  const cancel = () => answer(null)
  return (
    <Modal titleId="name-title" onClose={cancel}>
      <form
        className="dialog help-dialog name-dialog"
        onSubmit={(event) => {
          event.preventDefault()
          const name = cleanName(String(new FormData(event.currentTarget).get('name')))
          if (name) answer(name)
        }}
      >
        <h2 id="name-title">{joining ? 'Join the room' : 'Open a room'}</h2>
        <label>
          Your name
          <input
            name="name"
            defaultValue={loadName()}
            placeholder="Shown above your car"
            required
            pattern=".*\S.*"
            title="Enter a name"
            maxLength={roomLimits.name}
            autoComplete="nickname"
            spellCheck={false}
          />
        </label>
        <button type="submit" className="primary-button">
          {joining ? 'Join' : 'Open the room'}
        </button>
        <IconButton label={joining ? 'Drive alone' : 'Cancel'} onClick={cancel}>
          <X />
        </IconButton>
      </form>
    </Modal>
  )
}
