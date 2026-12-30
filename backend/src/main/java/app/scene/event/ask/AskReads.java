package app.scene.event.ask;

import app.scene.event.aicontext.EventContext;
import app.scene.event.application.ApplicationTableService;
import app.scene.event.checkin.CheckInService;
import app.scene.event.expense.ExpenseService;
import app.scene.event.fee.FeeService;
import app.scene.event.group.GroupPublisher;
import app.scene.event.group.GroupService;
import app.scene.event.notice.NoticeService;
import app.scene.event.question.QuestionService;
import app.scene.event.ride.RideService;
import app.scene.event.room.RoomPublisher;
import app.scene.event.room.RoomRepository;
import app.scene.event.room.RoomService;
import app.scene.event.schedule.ScheduleService;
import app.scene.event.task.OperatorTaskCommandService;
import app.scene.event.team.TeamService;
import app.scene.space.EventUserRepository;
import org.springframework.stereotype.Component;

/**
 * The reads an answer is made of (DEC-193): the same services the screens call, each with the
 * asker's id, so its numbers are the screen's and a refusal is the screen's. {@code roster} and
 * {@code operators} only tell which names to take out of what goes to the model.
 */
@Component
record AskReads(
    ApplicationTableService table,
    CheckInService checkIns,
    GroupService groups,
    GroupPublisher shownGroups,
    RoomService rooms,
    RoomPublisher shownRooms,
    RideService rides,
    FeeService fees,
    ExpenseService expenses,
    OperatorTaskCommandService tasks,
    TeamService teams,
    ScheduleService schedule,
    NoticeService notices,
    QuestionService questions,
    EventContext context,
    RoomRepository roster,
    EventUserRepository operators) {}
