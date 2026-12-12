import { createLogger } from '../logger.js'

const logger = createLogger('hooks')

export interface Batch<Event, Context> {
  events: Event[]
  context: Context
  startup: boolean
}

type Observer<E, C> = (batch: Batch<E, C>) => void | Promise<void>

/** Independent observers receive an isolated copy of the complete batch. */
export class HookBus<Event, Context> {
  private observers = new Set<Observer<Event, Context>>()

  subscribe(observer: Observer<Event, Context>) {
    this.observers.add(observer)
    return () => this.observers.delete(observer)
  }

  publish(batch: Batch<Event, Context>) {
    for (const observer of this.observers) {
      void Promise.resolve().then(() => observer(structuredClone(batch)))
        .catch(() => logger.error('Hook observer failed to process a batch.'))
    }
  }
}
