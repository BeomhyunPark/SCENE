package app.scene.event.form.mapper;

import app.scene.event.form.param.EventFormKey;
import app.scene.event.form.param.FormAcceptingUpdate;
import app.scene.event.form.param.FormCompletionNoticeUpdate;
import app.scene.event.form.param.FormInsert;
import app.scene.event.form.param.FormPeriodUpdate;
import app.scene.event.form.param.FormSetupUpdate;
import app.scene.event.form.param.FormStartNoticeUpdate;
import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface FormMapper {

  int save(FormInsert insert);

  int updateAccepting(FormAcceptingUpdate update);

  int updatePeriod(FormPeriodUpdate update);

  int closeForEventEnd(EventFormKey key);

  int updateSetup(FormSetupUpdate update);

  int updateStartNotice(FormStartNoticeUpdate update);

  int updateCompletionNotice(FormCompletionNoticeUpdate update);
}
