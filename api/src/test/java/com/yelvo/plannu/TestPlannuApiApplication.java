package com.yelvo.plannu;

import org.springframework.boot.SpringApplication;

public class TestPlannuApiApplication {

	public static void main(String[] args) {
		SpringApplication.from(PlannuApiApplication::main).with(TestcontainersConfiguration.class).run(args);
	}

}
