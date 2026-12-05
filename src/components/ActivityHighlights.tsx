import type { ReactNode } from 'react'
import { FishIcon, PineIcon, TrailIcon } from './ActivityIcons'
import styles from './ActivityHighlights.module.css'

// Campground-level highlights only: the forest, the river, the trails and the
// fishing (the campground also has a lake, not yet mentioned here). Nothing
// here says where any individual campsite is.
const highlights: { icon: ReactNode; title: string; text: string }[] = [
  {
    icon: <TrailIcon />,
    title: 'Hike the forest trails',
    text: 'Trails wind through the pines around the campground, for easy strolls and longer walks.',
  },
  {
    icon: <FishIcon />,
    title: 'Fish the river',
    text: 'A river runs through the forest, with quiet places to cast a line and settle in.',
  },
  {
    icon: <PineIcon />,
    title: 'Slow down among the pines',
    text: 'Tall trees, dappled light and quiet evenings make a place to unwind.',
  },
]

export function ActivityHighlights() {
  return (
    <section id="activities" aria-labelledby="activities-heading">
      <div className="container">
        <h2 id="activities-heading" className={styles.heading}>
          Forest, river and trails
        </h2>
        <ul className={styles.list}>
          {highlights.map(({ icon, title, text }) => (
            <li key={title} className={styles.item}>
              <span className={styles.icon}>{icon}</span>
              <h3 className={styles.title}>{title}</h3>
              <p className={styles.text}>{text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
