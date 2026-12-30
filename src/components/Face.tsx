import { avatarFor } from '../rooms/avatar'

export interface FaceProps {
  name: string
  twin: number
  color: string
}

export default function Face({ name, twin, color }: FaceProps) {
  return <img className="face" src={avatarFor(name, twin, color)} alt="" draggable={false} />
}
