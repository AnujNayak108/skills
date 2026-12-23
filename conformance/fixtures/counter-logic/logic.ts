import type {
  ICounterContract,
  ICounterRequest,
  ICounterResponse,
  ICounterState,
  ICounterUpdated,
} from './generated/org.acme.counter@1.0.0';

class CounterLogic extends TemplateLogic<ICounterContract, ICounterState> {
  async init(data: ICounterContract): Promise<InitResponse<ICounterState>> {
    return {
      state: {
        $class: 'org.acme.counter@1.0.0.CounterState',
        stateId: 'counter-state',
        $identifier: 'counter-state',
        count: 0,
        owner: data.owner,
      },
    };
  }

  async trigger(
    data: ICounterContract,
    request: ICounterRequest,
    state: ICounterState,
  ): Promise<TriggerResponse<ICounterState>> {
    const currentCount = state.count ?? 0;
    const newCount = currentCount + request.increment;

    if (newCount > data.maxCount) {
      throw new Error(`Count ${newCount} exceeds maximum ${data.maxCount}`);
    }

    const timestamp = request.$timestamp ?? new Date().toISOString();

    return {
      result: {
        $class: 'org.acme.counter@1.0.0.CounterResponse',
        $timestamp: timestamp,
        message: `${data.owner}'s count is now ${newCount}`,
        newCount,
      },
      state: {
        $class: 'org.acme.counter@1.0.0.CounterState',
        stateId: state.stateId,
        $identifier: state.stateId,
        count: newCount,
        owner: state.owner,
      },
      events: [
        {
          $class: 'org.acme.counter@1.0.0.CounterUpdated',
          $timestamp: timestamp,
          previousCount: currentCount,
          nextCount: newCount,
        },
      ],
    };
  }
}

export default CounterLogic;
