package com.yelvo.plannu.planning.internal.rules;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Objects;
import java.util.stream.LongStream;

/**
 * The steps of the emergency reserve: small ones first, then one about every tenth of the target. Port of the
 * milestone functions of web/src/domain/reserve.ts. Money in cents.
 */
public final class Milestones {

	public static final int MAX = 30;

	/** First steps, close together: the early wins are what gets people going. */
	private static final long[] FIRST_STEPS = LongStream.of(500, 1000, 2000, 3000, 5000, 7500, 10000, 15000, 20000,
		30000, 50000, 75000, 100000, 150000, 200000, 300000, 500000).map(reais -> reais * 100).toArray();

	private Milestones() {
	}

	public enum State {
		REACHED, CURRENT, LOCKED
	}

	public record Milestone(long cents, State state) {
	}

	/** Largest round number (1, 2, 2.5 or 5 times a power of ten) that is not above {@code value}. */
	private static long roundStep(double value) {
		double power = Math.pow(10, Math.floor(Math.log10(value)));
		double factor = value >= 5 * power ? 5 : value >= 2.5 * power ? 2.5 : value >= 2 * power ? 2 : 1;
		return Math.round(factor * power);
	}

	/** Small steps up to the target: close together at first, then one about every tenth of it. */
	public static List<Long> defaultSteps(long target) {
		if (target <= 0) {
			return List.of();
		}
		if (target < 10000) {
			return List.of(target);
		}
		long base = roundStep(target / 10.0);
		List<Long> steps = stepsUpTo(target, base);
		for (long wider = 2; steps.size() > MAX; wider *= 2) {
			steps = stepsUpTo(target, base * wider);
		}
		return steps;
	}

	private static List<Long> stepsUpTo(long target, long step) {
		List<Long> steps = new ArrayList<>();
		for (long value : FIRST_STEPS) {
			if (value - (steps.isEmpty() ? 0 : steps.get(steps.size() - 1)) >= step) {
				break;
			}
			steps.add(value);
		}
		long last = steps.isEmpty() ? 0 : steps.get(steps.size() - 1);
		long start = (last / step + 1) * step;
		// A step right below the target would be reached together with it.
		for (long value = start; value <= target - step / 2.0; value += step) {
			steps.add(value);
		}
		steps.add(target);
		return steps;
	}

	/** Sorted, unique, inside the target, with the target as the last one. */
	public static List<Long> normalize(long[] values, long target) {
		List<Long> steps = new ArrayList<>(Arrays.stream(values).filter(v -> v > 0 && v < target).sorted().distinct().boxed().toList());
		steps.add(target);
		return steps;
	}

	/** The steps of a plan (custom ones, or generated from the target) with where {@code current} stands. */
	public static List<Milestone> of(long[] custom, long target, long current) {
		List<Long> steps = custom != null ? normalize(custom, target) : defaultSteps(target);
		Long next = steps.stream().filter(v -> v > current).findFirst().orElse(null);
		return steps.stream()
			.map(cents -> new Milestone(cents, cents <= current ? State.REACHED : Objects.equals(cents, next) ? State.CURRENT : State.LOCKED))
			.toList();
	}

	/** Highest step reached, 0 when none. */
	public static long reached(List<Milestone> milestones) {
		return milestones.stream().filter(m -> m.state() == State.REACHED).mapToLong(Milestone::cents).max().orElse(0);
	}

}
